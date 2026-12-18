"""Shared team picture: who does what, who is busy with what, and who fits a new request.

Every agent sees this before it starts work, so the team stays coherent: nobody duplicates a
teammate's job, and misrouted work goes back to the front desk instead of being forced through.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from sqlalchemy import func, select

from ..db import AgentState, Ticket

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from ..registry import AgentSpec, Registry

OPEN = ("todo", "doing", "awaiting_approval", "blocked", "review")
_STOP = set("a an and are as at be by for from has have in into is it its of on or our that the this to was we with you your "
            "will can should must not no all any each per via when what who why how do does did i me my please need needs".split())


def _words(text: str) -> list[str]:
    out = []
    for w in re.findall(r"[a-z0-9]+", text.lower()):
        if len(w) > 2 and w not in _STOP:
            out.append(w[:-1] if w.endswith("s") and len(w) > 4 else w)  # crude plural folding
    return out


def agent_profile(agent: "AgentSpec", dept_label: str) -> str:
    # The name and title say what the role is in the fewest words, so they count three times.
    return " ".join([agent.name, agent.title] * 3 + [dept_label, agent.mission, *agent.responsibilities, agent.job_description])


@dataclass
class Candidate:
    agent_id: str
    score: float
    matched: list[str]


def rank_agents(text: str, registry: "Registry", limit: int = 3) -> list[Candidate]:
    """Keyword match of a request against each worker's role. A hint for the dispatcher and the
    fallback when no model is available; the dispatcher's own judgment wins."""
    labels = {d.id: d.label for d in registry.office.departments}
    docs = {a.id: Counter(_words(agent_profile(a, labels.get(a.department, a.department))))
            for a in registry.workers() if a.enabled}
    if not docs:
        return []
    df: Counter[str] = Counter()
    for c in docs.values():
        df.update(set(c))
    n = len(docs)
    query = set(_words(text))
    ranked = []
    for aid, counts in docs.items():
        hits = [w for w in query if w in counts]
        score = sum(math.log(1 + n / df[w]) * (1 + math.log(counts[w])) for w in hits)
        if score > 0:
            ranked.append(Candidate(aid, round(score, 2), sorted(hits)))
    ranked.sort(key=lambda c: (-c.score, c.agent_id))
    return ranked[:limit]


async def team_rows(session: "AsyncSession", registry: "Registry") -> list[dict[str, Any]]:
    states = {s.agent_id: s for s in (await session.execute(select(AgentState))).scalars()}
    current_ids = [s.current_ticket_id for s in states.values() if s.current_ticket_id]
    titles = {t.id: t.title for t in (await session.execute(select(Ticket).where(Ticket.id.in_(current_ids)))).scalars()} if current_ids else {}
    open_counts = dict((await session.execute(
        select(Ticket.assignee, func.count()).where(Ticket.status.in_(OPEN)).group_by(Ticket.assignee))).all())
    labels = {d.id: d.label for d in registry.office.departments}
    rows = []
    for a in registry.agents.values():
        st = states.get(a.id)
        activity = st.activity if st else "idle"
        enabled = a.enabled and (st.enabled if st else True)
        current = st.current_ticket_id if st and activity not in ("idle", "error") else None
        rows.append({
            "id": a.id, "name": a.name, "title": a.title, "department": a.department,
            "department_label": labels.get(a.department, a.department), "mission": " ".join(a.mission.split()),
            "dispatcher": a.id == registry.office.dispatcher, "enabled": enabled, "activity": activity,
            "current_ticket_id": current, "current_ticket_title": titles.get(current) if current else None,
            "open_tickets": int(open_counts.get(a.id, 0)), "role": a.role, "status": a.status,
            "starts_on": [t.description for t in a.event_triggers if t.description] + [f"{t.title} ({t.cron})" for t in a.triggers],
        })
    return rows


async def team_status_text(session: "AsyncSession", registry: "Registry", me: str | None = None) -> str:
    lines = []
    for r in await team_rows(session, registry):
        if r["id"] == me:
            continue
        if r["status"] == "on_leave":
            state = "ON LEAVE, do not assign"
        elif not r["enabled"]:
            state = "paused"
        elif r["current_ticket_id"]:
            state = f"{r['activity']} on #{r['current_ticket_id']} \"{r['current_ticket_title']}\""
        else:
            state = r["activity"]
        role = " (front desk: routes new requests)" if r["dispatcher"] else " (reporter: writes the briefing, never assign)" \
            if r["role"] == "reporter" else ""
        line = f"- {r['id']} {r['name']}, {r['title']}{role}: {state}; {r['open_tickets']} open ticket(s)"
        if r["role"] == "worker" and not registry.legacy:  # hired staff: the Officer routes on these
            job = r["mission"][:240]
            starts = "; ".join(r["starts_on"][:4])
            line += f"\n    job: {job}" + (f"\n    starts by itself on: {starts}" if starts else "")
        lines.append(line)
    return "Team right now:\n" + ("\n".join(lines) or "- (nobody else)")
