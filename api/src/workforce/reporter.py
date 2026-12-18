"""The Reporter's dashboard: live numbers on the team's work, and the team briefing at set times of day.

The numbers are computed on every request (free). The briefing is a Reporter run, started every day at each of
`briefing_times` (08:00, 12:00 and 17:00 by default) in `briefing_timezone` (America/Los_Angeles by default), so
the times follow daylight saving. A time missed by more than `briefing_late_minutes` (the server was down) is
skipped; the next one covers it. People can also ask for one at any time from the dashboard.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

from .db import Agent, AgentState, Approval, Connection, Draft, Report, Run, Ticket, UsageEntry
from .runtime.tools import TOOLS, Tool, ToolContext, _obj

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from .config import Settings
    from .db import Database
    from .registry import Registry
    from .runtime.events import EventBus

REPORTER = "REPORTER"
OPEN = ("triage", "needs_info", "todo", "doing", "awaiting_approval", "review", "blocked")


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    dt = _aware(dt)
    return dt.isoformat() if dt else None


async def dashboard(s: "AsyncSession", registry: "Registry", settings: "Settings", outputs: int = 12,
                    excerpt: int = 500) -> dict[str, Any]:
    tz = ZoneInfo(settings.timezone)
    now = datetime.now(timezone.utc)
    today = datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0)
    week = now - timedelta(days=7)
    since14 = (today - timedelta(days=13)).astimezone(timezone.utc)

    staff = {a.id: a for a in (await s.execute(select(Agent))).scalars()}
    names = {**{aid: a.name for aid, a in staff.items()}, **{aid: sp.name for aid, sp in registry.agents.items()}}
    by_status = dict((await s.execute(select(Ticket.status, func.count()).group_by(Ticket.status))).all())
    spend_today = float((await s.execute(select(func.coalesce(func.sum(UsageEntry.cost_usd), 0.0))
                                         .where(UsageEntry.ts >= today.astimezone(timezone.utc)))).scalar() or 0)
    spend_week = dict((await s.execute(select(UsageEntry.agent_id, func.sum(UsageEntry.cost_usd))
                                       .where(UsageEntry.ts >= week).group_by(UsageEntry.agent_id))).all())
    pending_approvals = (await s.execute(select(Approval).where(Approval.status == "pending").order_by(Approval.id))).scalars().all()
    pending_drafts = (await s.execute(select(func.count()).select_from(Draft).where(Draft.status == "pending"))).scalar() or 0

    # Flow: tickets opened and finished per day over two weeks (in the office's time zone).
    recent = (await s.execute(select(Ticket.created_at, Ticket.updated_at, Ticket.status)
                              .where((Ticket.created_at >= since14) | (Ticket.updated_at >= since14)))).all()
    days = [(today - timedelta(days=13 - i)).date() for i in range(14)]
    flow = {d: {"opened": 0, "done": 0} for d in days}
    done_today = done_week = 0
    for created, updated, status in recent:
        c, u = _aware(created), _aware(updated)
        if c and c >= since14:
            d = c.astimezone(tz).date()
            if d in flow:
                flow[d]["opened"] += 1
        if status == "done" and u:
            d = u.astimezone(tz).date()
            if d in flow:
                flow[d]["done"] += 1
            done_today += u >= today.astimezone(timezone.utc)
            done_week += u >= week

    open_rows = (await s.execute(select(Ticket.assignee, Ticket.status, func.count()).where(Ticket.status.in_(OPEN))
                                 .group_by(Ticket.assignee, Ticket.status))).all()
    done_by = dict((await s.execute(select(Ticket.assignee, func.count()).where(Ticket.status == "done", Ticket.updated_at >= week)
                                    .group_by(Ticket.assignee))).all())
    states = {st.agent_id: st for st in (await s.execute(select(AgentState))).scalars()}
    per: dict[str, dict[str, int]] = {}
    for assignee, status, n in open_rows:
        per.setdefault(assignee, {}).setdefault(status, 0)
        per[assignee][status] += n
    agents = []
    for aid, a in staff.items():
        if a.status == "terminated":
            continue
        st = states.get(aid)
        counts = per.get(aid, {})
        agents.append({
            "id": aid, "name": a.name, "position": a.position, "status": a.status, "role": a.role, "fruit": a.fruit,
            "permanent": a.permanent,
            "activity": st.activity if st else "idle", "current_ticket_id": st.current_ticket_id if st else None,
            "open": sum(counts.values()), "blocked": counts.get("blocked", 0), "review": counts.get("review", 0),
            "done_7d": int(done_by.get(aid, 0)), "spend_7d_usd": round(float(spend_week.get(aid) or 0), 4),
        })
    agents.sort(key=lambda r: (not r["permanent"], r["name"].lower()))

    attention: list[dict[str, Any]] = []
    for t in (await s.execute(select(Ticket).where(Ticket.status == "blocked").order_by(Ticket.updated_at.desc()).limit(15))).scalars():
        attention.append({"kind": "blocked", "ticket_id": t.id, "title": t.title, "who": names.get(t.assignee, t.assignee),
                          "since": _iso(t.updated_at), "detail": (t.result or "")[-300:]})
    for t in (await s.execute(select(Ticket).where(Ticket.status == "needs_info").limit(10))).scalars():
        attention.append({"kind": "question", "ticket_id": t.id, "title": t.title, "who": t.created_by, "since": _iso(t.updated_at),
                          "detail": "Waiting for the requester to answer a question"})
    for a in pending_approvals[:15]:
        attention.append({"kind": "approval", "approval_id": a.id, "title": a.reason or a.tool_name, "who": names.get(a.agent_id, a.agent_id),
                          "since": _iso(a.created_at), "detail": f"{a.tool_name} ({a.tier})"})
    if pending_drafts:
        attention.append({"kind": "drafts", "title": f"{pending_drafts} drafted repl{'y' if pending_drafts == 1 else 'ies'} to approve and send",
                          "who": "", "since": None, "detail": ""})
    for a in staff.values():
        if a.status == "hiring" and a.jd_error:
            attention.append({"kind": "hiring", "agent_id": a.id, "title": f"Hiring {a.name} stalled", "who": a.name, "since": _iso(a.updated_at),
                              "detail": a.jd_error[:300]})
    for c in (await s.execute(select(Connection).where(Connection.status.in_(("error", "degraded")), Connection.enabled.is_(True)))).scalars():
        attention.append({"kind": "plugin", "connection_id": c.id, "title": f"Plugin “{c.name}” is {c.status}", "who": "",
                          "since": _iso(c.last_polled_at), "detail": (c.status_detail or "")[:300]})

    outs = []
    for t in (await s.execute(select(Ticket).where(Ticket.status.in_(("done", "review")), Ticket.result != "")
                              .order_by(Ticket.updated_at.desc()).limit(outputs))).scalars():
        outs.append({"ticket_id": t.id, "title": t.title, "status": t.status, "who": names.get(t.assignee, t.assignee),
                     "agent_id": t.assignee, "at": _iso(t.updated_at),
                     "result": (t.result[:excerpt] + "…") if len(t.result) > excerpt else t.result,
                     "relation": (t.relation or {}).get("behavior")})

    brief = (await s.execute(select(Report).where(Report.kind == "briefing").order_by(Report.id.desc()).limit(1))).scalar()
    open_total = sum(n for st, n in by_status.items() if st in OPEN)
    return {
        "generated_at": now.isoformat(),
        "kpis": {
            "open": open_total, "in_progress": int(by_status.get("doing", 0)),
            "waiting_on_people": int(by_status.get("awaiting_approval", 0)) + int(by_status.get("needs_info", 0)) + len(pending_approvals)
            + int(pending_drafts),
            "in_review": int(by_status.get("review", 0)), "blocked": int(by_status.get("blocked", 0)),
            "done_today": int(done_today), "done_7d": int(done_week),
            "spend_today_usd": round(spend_today, 4), "spend_7d_usd": round(sum(float(v or 0) for v in spend_week.values()), 4),
        },
        "by_status": {k: int(v) for k, v in by_status.items()},
        "flow": [{"day": d.isoformat(), **v} for d, v in flow.items()],
        "agents": agents,
        "attention": attention,
        "outputs": outs,
        "briefing": {"id": brief.id, "body_md": brief.body_md, "created_at": _iso(brief.created_at)} if brief else None,
    }


async def get_dashboard(ctx: ToolContext, args: dict[str, Any]) -> str:
    data = await dashboard(ctx.session, ctx.registry, ctx.settings, outputs=int(args.get("outputs") or 12), excerpt=600)
    data.pop("briefing", None)
    return json.dumps(data, default=str)[:30000]


TOOLS["get_dashboard"] = Tool(
    "get_dashboard", "The live team dashboard: work in each state, two-week flow, each agent's load and spend, items waiting on "
    "people, and the latest finished outputs with their results. Use it before writing a briefing.",
    _obj({"outputs": {"type": "integer", "minimum": 1, "maximum": 30}}, []), "T0", get_dashboard)


BRIEF_PROMPT = (
    "Write the team briefing now. Call get_dashboard first and use only its numbers. The office draws the numbers and "
    "charts itself; you give the judgement. Your final answer is one JSON object and nothing else: "
    '{"headline": "one sentence on the state of the team", "status": "on_track|watch|off_track", '
    '"decisions": [{"title": "what a person must decide or do", "why": "who is waiting and since when", '
    '"recommended": "your recommendation", "priority": "high|medium|low", "ticket_id": 123}], '
    '"moved": ["finished work worth knowing, with #ticket numbers"], '
    '"risks": [{"title": "stuck or at-risk work", "why": "the reason", "priority": "high|medium|low"}]}. '
    "At most 5 items per list, short sentences, no filler. Do not call write_report for it.")


def clock_times(times: list[str]) -> list[tuple[int, int]]:
    """Times written like 08:00, as sorted (hour, minute) pairs; anything unreadable is ignored."""
    out = set()
    for t in times or []:
        try:
            h, m = (int(x) for x in str(t).strip().split(":", 1))
        except ValueError:
            continue
        if 0 <= h < 24 and 0 <= m < 60:
            out.add((h, m))
    return sorted(out)


def briefing_slots(settings: "Settings", now: datetime | None = None) -> tuple[datetime | None, datetime | None]:
    """The latest scheduled briefing time at or before `now` and the next one after it, both in UTC.

    Each time is built on the local calendar day in the briefing time zone, so 08:00 stays 08:00 in Los Angeles
    on both sides of a daylight-saving change."""
    clock = clock_times(settings.briefing_times)
    if not clock:
        return None, None
    tz = ZoneInfo(settings.briefing_timezone)
    local = (now or datetime.now(timezone.utc)).astimezone(tz)
    days = [local.date() + timedelta(days=d) for d in (-1, 0, 1)]
    slots = sorted(datetime(d.year, d.month, d.day, h, m, tzinfo=tz).astimezone(timezone.utc) for d in days for h, m in clock)
    now_utc = local.astimezone(timezone.utc)
    last = max((x for x in slots if x <= now_utc), default=None)
    nxt = min((x for x in slots if x > now_utc), default=None)
    return last, nxt


async def maybe_brief(db: "Database", registry: "Registry", bus: "EventBus", settings: "Settings",
                      now: datetime | None = None) -> int | None:
    """Queue the team briefing when a scheduled time has passed and no briefing started since. Returns the run id."""
    spec = registry.agents.get(REPORTER)
    if spec is None or not spec.enabled or registry.legacy:
        return None
    now = now or datetime.now(timezone.utc)
    slot, _ = briefing_slots(settings, now)
    if slot is None or now - slot > timedelta(minutes=max(1, settings.briefing_late_minutes)):
        return None  # no time set, or the last one was missed long ago: wait for the next
    async with db.sessions() as s:
        busy = (await s.execute(select(Run.id).where(Run.agent_id == REPORTER, Run.kind == "briefing",
                                                     Run.status.in_(("queued", "running", "awaiting_approval"))))).first()
        if busy:
            return None
        last_run = _aware((await s.execute(select(func.max(Run.created_at)).where(Run.agent_id == REPORTER, Run.kind == "briefing"))).scalar())
        if last_run and last_run >= slot:
            return None  # this time's briefing already started
        run = Run(agent_id=REPORTER, kind="briefing", transcript=[{"role": "user", "text": BRIEF_PROMPT}])
        s.add(run)
        await s.flush()
        run_id = run.id
        await s.commit()
    bus.publish("run.updated", run_id=run_id, agent_id=REPORTER, status="queued", cost_usd=0)
    return run_id
