"""The org board at work: when an agent finishes, its output follows the lines drawn from it.

A line points the way output moves, from producer to receiver, with a free-text action word and a behaviour:
  copy     the receiver gets the output as a ticket and acts on it per its own instructions
  handoff  the receiver gets a ticket to continue the work
  approve  the output is final only after the receiver approves it (validate_work); a rejection goes back
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified

from .db import Relationship, Ticket, TicketComment, audit
from .runtime.tools import TOOLS, Tool, ToolContext, ToolInputError, _obj, ticket_dict

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from .registry import Registry
    from .runtime.events import EventBus

BEHAVIORS = ("copy", "handoff", "approve")
MAX_DEPTH = 5  # follow-up chains stop here, so two lines pointing at each other cannot loop forever
MAX_REJECTIONS = 3


def _rel(t: Ticket) -> dict[str, Any]:
    return dict(t.relation or {})


def _set_rel(t: Ticket, rel: dict[str, Any]) -> None:
    t.relation = rel
    flag_modified(t, "relation")


def _note(s: "AsyncSession", bus: "EventBus", ticket_id: int, author: str, text: str, kind: str = "routing") -> None:
    s.add(TicketComment(ticket_id=ticket_id, author=author, kind=kind, text=text))
    bus.publish("ticket.comment", ticket_id=ticket_id, author=author, kind=kind, text=text[:300])


def _excerpt(text: str, n: int) -> str:
    text = (text or "").strip()
    return text if len(text) <= n else text[:n] + "\n[cut]"


async def after_output(s: "AsyncSession", registry: "Registry", bus: "EventBus", ticket: Ticket) -> list[Ticket]:
    """Called when an agent's ticket run finished with the ticket in done or review. Returns the tickets it made."""
    if registry.legacy:
        return []
    producer = registry.agents.get(ticket.assignee)
    if producer is None:
        return []
    rel = _rel(ticket)
    if rel.get("validation"):  # a validator finished without giving a verdict
        if not rel.get("verdict"):
            ticket.status = "blocked"
            _note(s, bus, ticket.id, "office", "Finished without approving or rejecting (validate_work). A person should decide.")
        return []
    depth = int(rel.get("depth", 0))
    lines = [ln for ln in (await s.execute(select(Relationship).where(Relationship.from_agent == producer.id)
                                             .order_by(Relationship.id))).scalars().all() if ln.to_agent in registry.agents]
    if not lines:
        return []
    made: list[Ticket] = []
    approvers = [ln for ln in lines if ln.behavior == "approve"]
    if approvers and not rel.get("approved"):
        rnd = int(rel.get("round", 0)) + 1
        _set_rel(ticket, {**rel, "round": rnd})
        ticket.status = "review"
        for ln in approvers:
            receiver = registry.agents[ln.to_agent]
            vt = Ticket(
                title=f"{ln.verb[:1].upper()}{ln.verb[1:]}: {ticket.title}"[:300], priority=ticket.priority, assignee=ln.to_agent,
                created_by=producer.id, parent_id=ticket.id, source="relationship", untrusted=ticket.untrusted,
                relation={"relationship_id": ln.id, "behavior": "approve", "verb": ln.verb, "of_ticket": ticket.id,
                          "validation": True, "round": rnd, "depth": depth + 1},
                description=(
                    f"{producer.name} finished ticket #{ticket.id}. On the org board you {ln.verb} {producer.name}'s work, so it "
                    "is not final until you approve it.\n\n"
                    f"Check the output against your instructions and the original request. Then call validate_work with "
                    f"ticket_id <this ticket's number>, verdict 'approve' or 'reject', and notes. Reject only with specific, "
                    f"fixable notes; {producer.name} will redo the work with them.\n\n"
                    f"Original request (#{ticket.id}): {ticket.title}\n{_excerpt(ticket.description, 3000)}\n\n"
                    f"{producer.name}'s output:\n{_excerpt(ticket.result, 12000) or '(no result written)'}"))
            s.add(vt)
            await s.flush()
            made.append(vt)
            _note(s, bus, ticket.id, "office", f"Waiting for {receiver.name} to {ln.verb} this (ticket #{vt.id}).")
        await _publish(s, bus, ticket, made)
        return made
    if depth >= MAX_DEPTH:
        _note(s, bus, ticket.id, "office", f"Not passed on: this is follow-up number {depth} in a chain (limit {MAX_DEPTH}).")
        return []
    for ln in lines:
        if ln.behavior == "approve":
            continue
        receiver = registry.agents[ln.to_agent]
        if ln.behavior == "handoff":
            title = f"Continue from {producer.name}: {ticket.title}"
            ask = f"{producer.name} hands this over to you ({producer.name} {ln.verb} {receiver.name}). Continue the work from where they stopped."
        else:
            title = f"From {producer.name} ({ln.verb}): {ticket.title}"
            ask = (f"{producer.name} finished this and their output comes to you, because {producer.name} {ln.verb} {receiver.name} "
                   "on the org board. Do what your instructions say with it. If nothing is needed, say why and mark it done.")
        ft = Ticket(title=title[:300], priority=ticket.priority, assignee=ln.to_agent, created_by=producer.id, parent_id=ticket.id,
                    source="relationship", untrusted=ticket.untrusted,
                    relation={"relationship_id": ln.id, "behavior": ln.behavior, "verb": ln.verb, "of_ticket": ticket.id,
                              "depth": depth + 1},
                    description=(f"{ask}\n\nOriginal request (#{ticket.id}): {ticket.title}\n{_excerpt(ticket.description, 3000)}\n\n"
                                 f"{producer.name}'s output:\n{_excerpt(ticket.result, 12000) or '(no result written)'}"))
        s.add(ft)
        await s.flush()
        made.append(ft)
        _note(s, bus, ticket.id, "office", f"Passed to {receiver.name} ({ln.verb}): ticket #{ft.id}.")
    await _publish(s, bus, ticket, made)
    return made


async def _publish(s: "AsyncSession", bus: "EventBus", ticket: Ticket, made: list[Ticket]) -> None:
    for t in made:
        await audit(s, "office", "ticket.create", f"ticket:{t.id}", assignee=t.assignee, relation=t.relation)
        bus.publish("ticket.created", ticket=ticket_dict(t))
    bus.publish("ticket.updated", ticket=ticket_dict(ticket))


async def validate_work(ctx: ToolContext, args: dict[str, Any]) -> str:
    vt = await ctx.session.get(Ticket, int(args["ticket_id"]))
    if vt is None or vt.assignee != ctx.agent.id:
        raise ToolInputError(f"Ticket #{args['ticket_id']} is not assigned to you")
    rel = _rel(vt)
    if not rel.get("validation"):
        raise ToolInputError(f"Ticket #{vt.id} is not a validation ticket")
    if rel.get("verdict"):
        raise ToolInputError(f"You already gave a verdict on #{vt.id}: {rel['verdict']}")
    verdict, notes = args["verdict"], str(args.get("notes") or "").strip()
    if verdict == "reject" and len(notes) < 5:
        raise ToolInputError("Say what must change when you reject")
    original = await ctx.session.get(Ticket, int(rel["of_ticket"]))
    if original is None:
        raise ToolInputError("The work you were validating no longer exists")
    _set_rel(vt, {**rel, "verdict": verdict})
    vt.status, vt.result = "done", f"{verdict.upper()}: {notes}" if notes else verdict.upper()
    me, verb = ctx.agent.name, rel.get("verb", "validates")
    orel = _rel(original)
    if verdict == "reject":
        rejections = int(orel.get("rejections", 0)) + 1
        _set_rel(original, {**orel, "rejections": rejections})
        for other in (await ctx.session.execute(select(Ticket).where(Ticket.parent_id == original.id, Ticket.id != vt.id,
                                                                       Ticket.status.notin_(("done", "cancelled"))))).scalars():
            if _rel(other).get("validation") and _rel(other).get("round") == rel.get("round"):
                other.status = "cancelled"  # the work is being redone; every approver looks again at the new version
        if rejections >= MAX_REJECTIONS:
            original.status = "blocked"
            _note(ctx.session, ctx.bus, original.id, ctx.agent.id,
                  f"{me} rejected this {rejections} times ({verb}). A person should look. Last notes: {notes}", "note")
        else:
            original.status = "todo"
            _note(ctx.session, ctx.bus, original.id, ctx.agent.id, f"{me} sent this back ({verb}): {notes}", "note")
        outcome = f"Rejected. #{original.id} went back to its owner" + (" (blocked: too many rejections)." if rejections >= MAX_REJECTIONS else ".")
    else:
        siblings = [t for t in (await ctx.session.execute(select(Ticket).where(Ticket.parent_id == original.id))).scalars()
                    if _rel(t).get("validation") and _rel(t).get("round") == rel.get("round")]
        waiting = [t for t in siblings if t.id != vt.id and _rel(t).get("verdict") != "approve"]
        _note(ctx.session, ctx.bus, original.id, ctx.agent.id, f"{me} approved this ({verb})" + (f": {notes}" if notes else "."), "note")
        if waiting:
            outcome = f"Approved. #{original.id} still waits for {len(waiting)} other approver(s)."
        else:
            _set_rel(original, {**_rel(original), "approved": True})
            original.status = "done"
            made = await after_output(ctx.session, ctx.registry, ctx.bus, original)
            outcome = f"Approved. #{original.id} is done" + (f" and went on to tickets {', '.join('#' + str(t.id) for t in made)}." if made else ".")
    await audit(ctx.session, ctx.agent.id, "ticket.validate", f"ticket:{original.id}", verdict=verdict, validation=vt.id)
    ctx.bus.publish("ticket.updated", ticket=ticket_dict(vt))
    ctx.bus.publish("ticket.updated", ticket=ticket_dict(original))
    return outcome


TOOLS["validate_work"] = Tool(
    "validate_work", "Approve or reject a teammate's work that the org board says you validate. Use it on a validation ticket "
    "assigned to you. Reject only with specific notes; the work goes back to its owner.",
    _obj({"ticket_id": {"type": "integer", "description": "The validation ticket assigned to you"},
          "verdict": {"type": "string", "enum": ["approve", "reject"]},
          "notes": {"type": "string", "description": "What is good or what must change"}}, ["ticket_id", "verdict"]),
    "T1", validate_work)
