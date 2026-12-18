"""The provider-neutral agent loop.

One loop drives every agent on every model: call the model, run the tool calls it asks for
(subject to policy), feed results back, repeat until it stops calling tools. A run can pause
for human approval and resume later from its stored transcript.
"""

from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from jsonschema import Draft202012Validator
from sqlalchemy import func, select

from ..config import Settings
from ..db import AgentState, Approval, ChatMessage, Database, Run, Ticket, UsageEntry, audit, utcnow
from ..llm.router import ModelRouter
from ..llm.types import CompletionRequest, ProviderError, ToolSpec
from ..registry import AgentSpec, Registry, tier_rank
from .context import compact
from .events import EventBus
from .prompts import build_system
from .tools import Tool, ToolContext, ToolInputError, fallback_assign, ticket_dict, tools_for

log = logging.getLogger("workforce.loop")

TERMINAL = {"completed", "failed", "cancelled", "budget_blocked"}
# The Front Desk must be able to route a ticket that came from outside without a person approving every hand-off.
# Routing only picks which registered agent or human role gets the ticket; the run it starts stays tainted.
ROUTING_ONLY = {"assign_ticket"}


def effective_tier(agent: AgentSpec, tool: Tool, tainted: bool) -> str:
    tier = tool.tier
    override = agent.tool_tiers.get(tool.name)
    if override and tier_rank(override) > tier_rank(tier):
        tier = override
    if tainted and tool.writes and tier_rank(tier) < 2 and tool.name not in ROUTING_ONLY:
        tier = "T2"  # after reading untrusted content, shared-state writes need a human
    return tier


def needs_approval(agent: AgentSpec, tier: str) -> bool:
    return tier_rank(tier) >= 2 or tier_rank(tier) > tier_rank(agent.autonomy_ceiling)


class AgentRunner:
    def __init__(self, db: Database, registry: Registry, router: ModelRouter, bus: EventBus, settings: Settings):
        self.db = db
        self.registry = registry
        self.router = router
        self.bus = bus
        self.settings = settings
        self.brain: Any = None  # set by Platform.build
        self.staff: Any = None  # set by Platform.build

    # ------------------------------------------------------------------ helpers

    @staticmethod
    def _context(provider: Any, transcript: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """What the model sees of the run: old tool results shortened (context.py), unless the provider must
        receive its history unchanged. The stored transcript always stays complete."""
        return compact(transcript) if getattr(provider, "trims_context", True) else transcript

    async def _set_activity(self, session, agent_id: str, activity: str, detail: str = "", ticket_id: int | None = None) -> None:
        state = await session.get(AgentState, agent_id)
        if state is None:
            state = AgentState(agent_id=agent_id)
            session.add(state)
        state.activity, state.activity_detail, state.current_ticket_id, state.updated_at = activity, detail[:500], ticket_id, utcnow()
        self.bus.publish("agent.activity", agent_id=agent_id, activity=activity, detail=detail[:200], ticket_id=ticket_id)

    async def spent_today(self, session, agent_id: str) -> float:
        tz = ZoneInfo(self.settings.timezone)
        start = datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
        total = (await session.execute(
            select(func.coalesce(func.sum(UsageEntry.cost_usd), 0.0)).where(UsageEntry.agent_id == agent_id, UsageEntry.ts >= start)
        )).scalar()
        return float(total or 0.0)

    async def _finish(self, session, run: Run, status: str, text: str = "", error: str = "") -> None:
        run.status, run.finished_at = status, utcnow()
        if text:
            run.final_text = text
        if error:
            run.error = error
        agent = self.registry.get(run.agent_id)
        if run.ticket_id:
            ticket = await session.get(Ticket, run.ticket_id)
            if ticket is not None and run.kind == "triage":
                if ticket.status == "triage":  # the front desk ended without routing it
                    why = "the front desk did not route it" if status == "completed" else f"front desk run {status}"
                    await fallback_assign(session, self.registry, self.bus, ticket, why)
            elif ticket is not None and ticket.assignee == run.agent_id:  # not handed to someone else meanwhile
                if status == "completed" and ticket.status in ("todo", "doing", "awaiting_approval"):
                    ticket.status, ticket.result = "review", ticket.result or text
                elif status in ("failed", "budget_blocked"):
                    ticket.status = "blocked"
                    ticket.result = (ticket.result + "\n" if ticket.result else "") + f"[{status}] {error or text}"
                self.bus.publish("ticket.updated", ticket=ticket_dict(ticket))
                if status == "completed" and run.kind == "ticket" and ticket.status in ("done", "review"):
                    from ..relations import after_output  # the org board: pass the output on

                    await after_output(session, self.registry, self.bus, ticket)
        if run.kind == "briefing" and status == "completed" and text.strip():
            from ..db import Report  # the Reporter's briefing is its final answer

            from ..reporter import dashboard
            from ..reportfmt import briefing_body

            data = await dashboard(session, self.registry, self.settings)
            report = Report(agent_id=agent.id, kind="briefing", title="Team briefing", body_md=briefing_body(data, text))
            session.add(report)
            await session.flush()
            self.bus.publish("report.created", report_id=report.id, agent_id=agent.id, title=report.title)
        if run.kind == "chat":
            reply = text or (f"I could not complete that: {error}" if error else "")
            if reply:
                session.add(ChatMessage(agent_id=agent.id, role="agent", author=agent.id, text=reply, run_id=run.id))
                self.bus.publish("chat.message", agent_id=agent.id, role="agent", text=reply)
        activity = {"completed": "idle", "budget_blocked": "blocked"}.get(status, "error" if status == "failed" else "idle")
        await self._set_activity(session, agent.id, activity, error[:200] if error else "")
        await audit(session, agent.id, f"run.{status}", f"run:{run.id}", cost_usd=round(run.cost_usd, 6), turns=run.turns)
        self.bus.publish("run.updated", run_id=run.id, agent_id=agent.id, status=status, cost_usd=run.cost_usd)

    # ------------------------------------------------------------------ main loop

    async def execute(self, run_id: int) -> None:
        try:
            await self._execute(run_id)
        except Exception as e:  # never let one agent crash the worker
            log.exception("run %s crashed", run_id)
            async with self.db.sessions() as s:
                run = await s.get(Run, run_id)
                if run and run.status not in TERMINAL:
                    await self._finish(s, run, "failed", error=f"internal error: {e}")
                    await s.commit()

    async def _execute(self, run_id: int) -> None:
        async with self.db.sessions() as s:
            run = await s.get(Run, run_id)
            if run is None or run.status in TERMINAL or run.status == "awaiting_approval":
                return
            agent = self.registry.get(run.agent_id)
            run.status = "running"
            run.started_at = run.started_at or utcnow()
            await self._set_activity(s, agent.id, "working", "", run.ticket_id)
            await s.commit()

        tools = tools_for(agent)
        tool_map = {t.name: t for t in tools}
        tool_specs = [ToolSpec(t.name, t.description, t.input_schema) for t in tools]
        system = build_system(agent, self.registry)
        try:
            route = self.router.route(self.settings.force_model or agent.model.primary, allow_external=agent.data_policy.allow_external_llm)
        except ProviderError as e:
            async with self.db.sessions() as s:
                await self._finish(s, await s.get(Run, run_id), "failed", error=str(e))
                await s.commit()
            return

        while True:
            # ---- guards: kill switch, pause, budgets, turn limit
            async with self.db.sessions() as s:
                run = await s.get(Run, run_id)
                state = await s.get(AgentState, agent.id)
                if self.settings.kill_switch or (state is not None and not state.enabled):
                    run.status = "queued"  # resumes when the agent is re-enabled
                    await self._set_activity(s, agent.id, "idle", "paused")
                    await s.commit()
                    return
                if run.turns >= agent.limits.max_turns_per_run:
                    await self._finish(s, run, "failed", error=f"turn limit ({agent.limits.max_turns_per_run}) reached")
                    await s.commit()
                    return
                if run.cost_usd >= agent.limits.max_cost_per_run_usd:
                    await self._finish(s, run, "budget_blocked", error=f"per-run cost cap ${agent.limits.max_cost_per_run_usd} reached")
                    await s.commit()
                    return
                spent = await self.spent_today(s, agent.id)
                if spent >= agent.limits.daily_budget_usd:
                    await self._finish(s, run, "budget_blocked", error=f"daily budget ${agent.limits.daily_budget_usd} used (${spent:.4f})")
                    await s.commit()
                    return
                transcript = list(run.transcript)
                tainted = run.tainted
                await self._set_activity(s, agent.id, "thinking", "", run.ticket_id)
                await s.commit()

            # ---- model call (no DB transaction held open)
            started = time.monotonic()
            try:
                resp = await route.provider.complete(
                    route.model,
                    CompletionRequest(system=system, transcript=self._context(route.provider, transcript), tools=tool_specs,
                                      max_tokens=min(agent.model.max_tokens, route.max_tokens), effort=agent.model.effort,
                                      cache_key=f"yesfig-agent-{agent.id}"),
                )
            except ProviderError as e:
                async with self.db.sessions() as s:
                    await self._finish(s, await s.get(Run, run_id), "failed", error=str(e))
                    await s.commit()
                return
            latency_ms = int((time.monotonic() - started) * 1000)

            async with self.db.sessions() as s:
                run = await s.get(Run, run_id)
                cost = route.cost(resp.usage)
                s.add(UsageEntry(agent_id=agent.id, run_id=run.id, provider=resp.provider, model=resp.model,
                                 input_tokens=resp.usage.input_tokens, output_tokens=resp.usage.output_tokens,
                                 cache_read_tokens=resp.usage.cache_read_tokens, cache_write_tokens=resp.usage.cache_write_tokens,
                                 cost_usd=cost, latency_ms=latency_ms))
                run.cost_usd += cost
                run.turns += 1
                run.model_alias = route.alias
                entry: dict[str, Any] = {"role": "assistant", "text": resp.text,
                                         "tool_calls": [{"id": c.id, "name": c.name, "input": c.input} for c in resp.tool_calls]}
                if resp.native:
                    entry["native"] = resp.native
                run.transcript = transcript + [entry]
                self.bus.publish("usage", agent_id=agent.id, cost_usd=cost, run_id=run.id)
                if resp.text:
                    self.bus.publish("agent.said", agent_id=agent.id, text=resp.text[:280], run_id=run.id)

                if resp.stop == "refusal":
                    await self._finish(s, run, "failed", error=f"model declined the request ({resp.refusal_detail or 'no detail'})")
                    await s.commit()
                    return
                if not resp.tool_calls:
                    note = "" if resp.stop != "max_tokens" else "\n[output truncated at max_tokens]"
                    await self._finish(s, run, "completed", text=(resp.text + note).strip())
                    await s.commit()
                    return

                ctx = ToolContext(session=s, agent=agent, run=run, registry=self.registry, bus=self.bus, timezone=self.settings.timezone,
                                  settings=self.settings, brain=self.brain)
                results: list[dict[str, Any]] = []
                pending = False
                for call in resp.tool_calls:
                    outcome = await self._handle_call(ctx, tool_map, call.id, call.name, call.input, tainted)
                    if outcome.get("pending_approval_id"):
                        pending = True
                    if outcome.get("taints"):
                        tainted = run.tainted = True
                    results.append(outcome)

                if pending:
                    run.pending_results = results
                    run.status = "awaiting_approval"
                    if run.ticket_id:
                        ticket = await s.get(Ticket, run.ticket_id)
                        if ticket:
                            ticket.status = "awaiting_approval"
                            self.bus.publish("ticket.updated", ticket=ticket_dict(ticket))
                    await self._set_activity(s, agent.id, "waiting_approval", "waiting for a human decision", run.ticket_id)
                    self.bus.publish("run.updated", run_id=run.id, agent_id=agent.id, status=run.status, cost_usd=run.cost_usd)
                    await s.commit()
                    return
                run.transcript = run.transcript + [{"role": "tool_results", "results": [_clean(r) for r in results]}]
                await s.commit()

    async def _handle_call(self, ctx: ToolContext, tool_map: dict[str, Tool], call_id: str, name: str,
                           args: dict[str, Any], tainted: bool) -> dict[str, Any]:
        tool = tool_map.get(name)
        if tool is None:
            return {"tool_call_id": call_id, "content": f"Tool '{name}' is not available to you.", "is_error": True}
        errors = sorted(Draft202012Validator(tool.input_schema).iter_errors(args), key=lambda e: list(e.path))
        if errors:
            return {"tool_call_id": call_id, "is_error": True,
                    "content": "Invalid arguments: " + "; ".join(e.message for e in errors[:3])}
        tier = effective_tier(ctx.agent, tool, tainted)
        if needs_approval(ctx.agent, tier):
            approval = Approval(run_id=ctx.run.id, agent_id=ctx.agent.id, tool_call_id=call_id, tool_name=name, tool_input=args,
                                tier=tier, tainted_context=tainted,
                                reason=str(args.get("action_summary") or f"{name} requires {tier} approval"))
            ctx.session.add(approval)
            await ctx.session.flush()
            await audit(ctx.session, ctx.agent.id, "approval.requested", f"approval:{approval.id}", tool=name, tier=tier)
            self.bus.publish("approval.created", approval=approval_dict(approval))
            return {"tool_call_id": call_id, "pending_approval_id": approval.id}
        return await self._run_tool(ctx, tool, call_id, args)

    async def _run_tool(self, ctx: ToolContext, tool: Tool, call_id: str, args: dict[str, Any]) -> dict[str, Any]:
        await self._set_activity(ctx.session, ctx.agent.id, "tool", tool.name, ctx.run.ticket_id)
        try:
            ctx.taint = False
            content = await tool.handler(ctx, args)
            return {"tool_call_id": call_id, "content": content, "is_error": False, "taints": tool.taints or ctx.taint}
        except ToolInputError as e:
            return {"tool_call_id": call_id, "content": str(e), "is_error": True}
        except Exception as e:  # tool bug or network failure: tell the model, keep the run alive
            log.exception("tool %s failed", tool.name)
            return {"tool_call_id": call_id, "content": f"Tool failed: {type(e).__name__}: {e}"[:500], "is_error": True}

    # ------------------------------------------------------------------ approvals

    async def resolve_approval(self, approval_id: int, approve: bool, decided_by: str, note: str = "") -> Approval:
        async with self.db.sessions() as s:
            approval = await s.get(Approval, approval_id)
            if approval is None:
                raise KeyError(approval_id)
            if approval.status != "pending":
                raise ValueError(f"approval {approval_id} is already {approval.status}")
            run = await s.get(Run, approval.run_id)
            agent = self.registry.get(approval.agent_id)
            approval.status = "approved" if approve else "rejected"
            approval.decided_by, approval.decision_note, approval.decided_at = decided_by, note, utcnow()
            await audit(s, decided_by, f"approval.{approval.status}", f"approval:{approval.id}", tool=approval.tool_name, note=note)

            if approve:
                ctx = ToolContext(session=s, agent=agent, run=run, registry=self.registry, bus=self.bus, timezone=self.settings.timezone,
                                  settings=self.settings, brain=self.brain)
                result = await self._run_tool(ctx, tools_for_map(agent)[approval.tool_name], approval.tool_call_id, approval.tool_input)
                if note:
                    result["content"] = f"{result['content']}\nApprover note: {note}"
            else:
                result = {"tool_call_id": approval.tool_call_id, "is_error": True,
                          "content": f"A human REJECTED this action{': ' + note if note else '.'} Do not retry it. Continue without it or report back."}

            results = [result if r.get("pending_approval_id") == approval.id else r for r in run.pending_results]
            run.pending_results = results
            if not any(r.get("pending_approval_id") for r in results):
                run.transcript = list(run.transcript) + [{"role": "tool_results", "results": [_clean(r) for r in results]}]
                run.pending_results = []
                run.status = "queued"
                if run.ticket_id:
                    ticket = await s.get(Ticket, run.ticket_id)
                    if ticket and ticket.status == "awaiting_approval":
                        ticket.status = "doing"
                        self.bus.publish("ticket.updated", ticket=ticket_dict(ticket))
            self.bus.publish("approval.decided", approval=approval_dict(approval))
            await s.commit()
            return approval


def tools_for_map(agent: AgentSpec) -> dict[str, Tool]:
    return {t.name: t for t in tools_for(agent)}


def _clean(r: dict[str, Any]) -> dict[str, Any]:
    return {"tool_call_id": r["tool_call_id"], "content": r.get("content", ""), "is_error": bool(r.get("is_error"))}


def approval_dict(a: Approval) -> dict[str, Any]:
    return {"id": a.id, "run_id": a.run_id, "agent_id": a.agent_id, "tool_name": a.tool_name, "tool_input": a.tool_input,
            "tier": a.tier, "reason": a.reason, "tainted_context": a.tainted_context, "status": a.status,
            "decided_by": a.decided_by, "decision_note": a.decision_note,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "decided_at": a.decided_at.isoformat() if a.decided_at else None}
