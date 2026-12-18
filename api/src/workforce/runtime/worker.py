"""Background worker: fires schedules, turns open tickets into runs, and runs agents concurrently.

Single-process for the pilot. At 30+ agents the same functions run under a durable workflow
engine (Temporal or DBOS, see docs/02) so runs survive restarts mid-call.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from croniter import croniter
from sqlalchemy import select

from ..config import Settings
from ..db import AgentState, ChatMessage, Database, Run, ScheduleState, Ticket, TicketComment, audit, utcnow
from ..registry import Registry
from .events import EventBus
from .loop import AgentRunner
from .prompts import now_line, ticket_prompt, triage_prompt
from .team import rank_agents, team_status_text
from .tools import fallback_assign
from .tools import ticket_dict

log = logging.getLogger("workforce.worker")
ACTIVE_RUN = ("queued", "running", "awaiting_approval")


class Worker:
    def __init__(self, db: Database, registry: Registry, runner: AgentRunner, bus: EventBus, settings: Settings):
        self.db, self.registry, self.runner, self.bus, self.settings = db, registry, runner, bus, settings
        self._tasks: dict[int, asyncio.Task[None]] = {}
        self._stop = asyncio.Event()
        self.connections: Any = None  # ConnectionService, Brain and Staff, set by Platform.build
        self.brain: Any = None
        self.staff: Any = None

    async def run_forever(self) -> None:
        await self.recover()
        while not self._stop.is_set():
            try:
                await self.tick()
            except Exception:
                log.exception("worker tick failed")
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=self.settings.worker_poll_seconds)
            except asyncio.TimeoutError:
                pass

    async def stop(self) -> None:
        self._stop.set()
        if self.connections is not None:
            await self.connections.stop()
        for t in self._tasks.values():
            t.cancel()

    async def recover(self) -> None:
        """Runs left 'running' by a crash or restart go back to the queue and resume from their transcript."""
        async with self.db.sessions() as s:
            for run in (await s.execute(select(Run).where(Run.status == "running"))).scalars():
                run.status = "queued"
            await s.commit()

    async def tick(self) -> None:
        if self.settings.kill_switch:
            return
        if self.connections is not None:
            await self.connections.tick()  # look at what is connected; never waits for the answers
        if self.brain is not None:
            await self.brain.tick()  # the office's own health sensors
        await self.fire_schedules()
        await self.pickup_tickets()
        if self.staff is not None and self.staff.active:
            from ..reporter import maybe_brief

            await self.staff.refresh_if_mcp_changed()
            await maybe_brief(self.db, self.registry, self.bus, self.settings)  # the Reporter's briefing, when work moved
        await self.dispatch()

    async def fire_schedules(self, now: datetime | None = None) -> int:
        tz = ZoneInfo(self.settings.timezone)
        now = (now or datetime.now(timezone.utc)).astimezone(tz)
        fired = 0
        async with self.db.sessions() as s:
            for agent in self.registry.agents.values():
                if not agent.enabled:
                    continue
                for i, trig in enumerate(agent.triggers):
                    key = f"{agent.id}:{i}:{trig.cron}"
                    state = await s.get(ScheduleState, key)
                    if state is None:  # first sight: start counting from now, do not back-fire
                        s.add(ScheduleState(key=key, last_fired_at=now.astimezone(timezone.utc)))
                        continue
                    last = state.last_fired_at
                    if last.tzinfo is None:
                        last = last.replace(tzinfo=timezone.utc)
                    nxt = croniter(trig.cron, last.astimezone(tz)).get_next(datetime)
                    if nxt <= now:
                        ticket = Ticket(title=trig.title, description=trig.description, priority=trig.priority,
                                        assignee=agent.id, created_by="scheduler", source="schedule")
                        s.add(ticket)
                        state.last_fired_at = now.astimezone(timezone.utc)
                        await s.flush()
                        await audit(s, "scheduler", "ticket.create", f"ticket:{ticket.id}", trigger=key)
                        self.bus.publish("ticket.created", ticket=ticket_dict(ticket))
                        fired += 1
            await s.commit()
        return fired

    async def pickup_tickets(self) -> int:
        created = 0
        async with self.db.sessions() as s:
            open_tickets = (await s.execute(
                select(Ticket).where(Ticket.status.in_(("todo", "triage"))).order_by(Ticket.id))).scalars().all()
            for ticket in open_tickets:
                desk = self.registry.dispatcher
                if ticket.status == "triage":
                    if desk is None or not desk.enabled:
                        await fallback_assign(s, self.registry, self.bus, ticket, "no front desk agent is available")
                        continue
                    ticket.assignee = desk.id
                if ticket.assignee not in self.registry.agents:
                    continue  # human tickets stay on the board for people
                agent = self.registry.get(ticket.assignee)
                state = await s.get(AgentState, agent.id)
                if not agent.enabled or (state is not None and not state.enabled):
                    continue
                busy = (await s.execute(select(Run.id).where(Run.ticket_id == ticket.id, Run.status.in_(ACTIVE_RUN)))).first()
                if busy:
                    continue
                comments = list((await s.execute(
                    select(TicketComment).where(TicketComment.ticket_id == ticket.id).order_by(TicketComment.id))).scalars())
                team = await team_status_text(s, self.registry, me=agent.id)
                if ticket.status == "triage":
                    said = [c.text for c in comments if c.author.startswith("human:")]
                    hints = [(c.agent_id, c.score, c.matched)
                             for c in rank_agents("\n".join([ticket.title, ticket.description, *said]), self.registry)]
                    returns = sum(1 for c in comments if c.kind == "routing" and c.text.startswith("Returned by"))
                    text, kind = triage_prompt(ticket, self.settings.timezone, comments, team, hints, returns), "triage"
                else:
                    text, kind = ticket_prompt(ticket, self.settings.timezone, comments, team), "ticket"
                    ticket.status = "doing"
                s.add(Run(agent_id=agent.id, ticket_id=ticket.id, kind=kind, transcript=[{"role": "user", "text": text}],
                          tainted=bool(ticket.untrusted)))  # work started by outside text: writes need a person
                self.bus.publish("ticket.updated", ticket=ticket_dict(ticket))
                created += 1
            await s.commit()
        return created

    async def dispatch(self) -> int:
        for run_id in [rid for rid, t in self._tasks.items() if t.done()]:
            self._tasks.pop(run_id)
        free = self.settings.max_concurrent_runs - len(self._tasks)
        if free <= 0:
            return 0
        started = 0
        async with self.db.sessions() as s:
            queued = (await s.execute(select(Run).where(Run.status == "queued").order_by(Run.id))).scalars().all()
            running_agents = {r.agent_id for r in (await s.execute(select(Run).where(Run.status == "running"))).scalars()}
            disabled = {st.agent_id for st in (await s.execute(select(AgentState).where(AgentState.enabled.is_(False)))).scalars()}
        for run in queued:
            if started >= free:
                break
            if run.id in self._tasks or run.agent_id in running_agents or run.agent_id in disabled:
                continue  # one run per agent at a time keeps its state coherent
            if run.agent_id not in self.registry.agents:
                continue
            running_agents.add(run.agent_id)
            self._tasks[run.id] = asyncio.create_task(self.runner.execute(run.id), name=f"run-{run.id}")
            started += 1
        return started

    async def wait_idle(self, timeout: float = 30.0) -> None:
        """Test helper: tick until nothing is queued or running."""
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            await self.pickup_tickets()
            await self.dispatch()
            if self._tasks:
                await asyncio.gather(*self._tasks.values(), return_exceptions=True)
                continue
            async with self.db.sessions() as s:
                left = (await s.execute(select(Run.id).where(Run.status.in_(("queued", "running"))))).first()
                todo = (await s.execute(select(Ticket.id, Ticket.assignee).where(Ticket.status == "todo"))).all()
            if not left and not any(a in self.registry.agents for _, a in todo):
                return
        raise TimeoutError("worker did not go idle")


async def start_chat_run(db: Database, registry: Registry, bus: EventBus, settings: Settings,
                         agent_id: str, text: str, author: str, history_limit: int = 12) -> int:
    """Record a human chat message and queue a chat run that sees the recent conversation."""
    registry.get(agent_id)
    async with db.sessions() as s:
        s.add(ChatMessage(agent_id=agent_id, role="human", author=author, text=text))
        bus.publish("chat.message", agent_id=agent_id, role="human", author=author, text=text)
        rows = (await s.execute(select(ChatMessage).where(ChatMessage.agent_id == agent_id, ChatMessage.role.in_(("human", "agent")))
                                .order_by(ChatMessage.id.desc()).limit(history_limit))).scalars().all()
        transcript = []
        for m in reversed(rows[1:]):  # earlier turns as plain text (provider-neutral)
            role = "user" if m.role == "human" else "assistant"
            if transcript and transcript[-1]["role"] == role:
                transcript[-1]["text"] += "\n\n" + m.text
            else:
                transcript.append({"role": role, "text": m.text} if role == "user" else {"role": role, "text": m.text, "tool_calls": []})
        if transcript and transcript[0]["role"] == "assistant":
            transcript.pop(0)
        transcript.append({"role": "user", "text": f"[chat from {author}] {text}\n\n{now_line(settings.timezone)}"})
        if len(transcript) >= 2 and transcript[-2]["role"] == "user":
            last = transcript.pop()
            transcript[-1]["text"] += "\n\n" + last["text"]
        run = Run(agent_id=agent_id, kind="chat", transcript=transcript)
        s.add(run)
        await audit(s, author, "chat.send", f"agent:{agent_id}")
        await s.flush()
        run_id = run.id
        await s.commit()
    return run_id
