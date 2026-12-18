"""Offline provider for tests and UI demos. It makes no network calls and costs nothing."""

from __future__ import annotations

import asyncio
import itertools
import json
import re
from collections.abc import Callable
from typing import Any

from .types import CompletionRequest, LLMResponse, ToolCall, Usage

Script = Callable[[CompletionRequest], LLMResponse]
_ids = itertools.count(1)


def reply(text: str = "", calls: list[tuple[str, dict[str, Any]]] | None = None) -> LLMResponse:
    tool_calls = [ToolCall(id=f"call_{next(_ids)}", name=n, input=i) for n, i in (calls or [])]
    return LLMResponse(text=text, tool_calls=tool_calls, stop="tool_use" if tool_calls else "end",
                       usage=Usage(input_tokens=100, output_tokens=20), provider="scripted", model="scripted")


class ScriptedProvider:
    """Returns queued responses in order; falls back to `default` when the queue is empty."""

    external = False

    def __init__(self, responses: list[LLMResponse] | None = None, default: Script | None = None, name: str = "scripted",
                 delay: float = 0.0):
        self.name = name
        self.delay = delay
        self.queue = list(responses or [])
        self.default = default
        self.requests: list[CompletionRequest] = []

    async def complete(self, model: str, req: CompletionRequest) -> LLMResponse:
        self.requests.append(req)
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.queue:
            return self.queue.pop(0)
        if self.default:
            return self.default(req)
        return reply("Done.")


def demo_script(req: CompletionRequest) -> LLMResponse:
    """Plausible offline behaviour so the office can be demoed without any model.

    Ticket runs: search the knowledge base, then (where the agent may) ask a human for approval or
    delegate a follow-up, then close the ticket. Chat runs get a fixed reply. No model is called.
    """
    first = req.transcript[0].get("text", "") if req.transcript else ""
    last = req.transcript[-1]
    step = sum(1 for e in req.transcript if e["role"] == "tool_results")
    tools = {t.name for t in req.tools}
    staff = demo_staff(first, req, step)
    if staff is not None:
        return staff
    triage = re.match(r"Triage request: ticket #(\d+)", first)
    if triage:  # front desk: route to the best keyword match, else the first non-desk teammate
        if step == 0 and "assign_ticket" in tools:
            hint = re.search(r"Keyword matches \(hints only\):\n- ([A-Z]+-\d+)", first)
            team = [x for x in re.findall(r"^- ([A-Z]+-\d+) ", first, re.M) if x != (hint.group(1) if hint else None)]
            target = hint.group(1) if hint else (team[0] if team else None)
            if target:
                return reply(f"Routing this to {target}.", [("assign_ticket", {
                    "ticket_id": int(triage.group(1)), "assignee": target,
                    "reason": "Demo mode: best keyword match for this request." if hint else "Demo mode: first available teammate."})])
        return reply("Routed.")
    ticket = re.search(r"ticket #(\d+)", first, re.I)
    if not ticket:
        return reply("Demo mode: no model is called, so I can't really answer. Switch my model in "
                     "config/models.yaml (haiku or the self-hosted alias) for real replies.")
    title = re.search(r"ticket #\d+ \(priority \w+\) from \S+: (.+)", first, re.I)
    query = title.group(1)[:80] if title else "company overview"
    tid = int(ticket.group(1))
    results = [str(r.get("content", "")) for e in req.transcript if e["role"] == "tool_results" for r in e.get("results", [])]

    # A playing agent really plays, even without a model: a bot plays the connected game and the findings are real.
    if "playtest_game" in tools and re.search(r"play|test|smoke", first, re.I):
        if step == 0:
            return reply("Let me see which games I can open.", [("list_games", {})])
        game = re.search(r'"game": "([^"]+)"', results[0]) if results else None
        if game is None:
            return reply("Nothing to play.", [("update_ticket", {"ticket_id": tid, "status": "blocked",
                                                                 "result": "No game is connected, or Chrome is missing on the server. " + (results[0][:300] if results else "")})]) if step == 1 else reply("Blocked: no game to play.")
        if step == 1:
            return reply(f"Playing {game.group(1)} with the explorer bot.", [("playtest_game", {"game": game.group(1), "seconds": 20, "persona": "explorer"})])
        if step == 2:
            return reply("Now the chaos bot, to shake out crashes.", [("playtest_game", {"game": game.group(1), "seconds": 15, "persona": "chaos"})])
        if step == 3 and "write_report" in tools:
            return reply("Writing up what I found.", [("write_report", {
                "kind": "general", "title": f"Playtest of {game.group(1)}",
                "body_markdown": "Demo mode: bots played the game; no model wrote this text, the measurements below are real.\n\n"
                           + "\n\n---\n\n".join(r[:3500] for r in results[1:3])})])
        if last["role"] == "tool_results" and step >= 5:
            return reply("Done. The findings are in the report and on the game's page in Setup.")
        found = sum(len(re.findall(r"^Finding \d+ \[S\d\]", r, re.M)) for r in results[1:3])
        return reply("Wrapping up.", [("update_ticket", {"ticket_id": tid, "status": "review",
                                                        "result": f"Played {game.group(1)} with two bots: {found} finding(s). See the report. (Demo mode: no model was called.)"})])

    # An inbox agent drafts a reply and stops: a person approves and sends it.
    signal = re.search(r"\[Signal #(\d+) · email\.received", first)
    if signal and "draft_email_reply" in tools:
        sid = int(signal.group(1))
        if step == 0:
            return reply("Reading the email.", [("get_signal", {"signal_id": sid})])
        if step == 1:
            return reply("Drafting a reply for a person to check.", [("draft_email_reply", {
                "signal_id": sid, "body": "Hello,\n\nThank you for your message. We have received it and a member of the YesFig team "
                                          "will follow up with the details shortly.\n\nBest regards,\nYesFig",
                "notes": "Demo mode: a placeholder reply, no model read the email. Rewrite before sending."})])
        if last["role"] == "tool_results" and step >= 3:
            return reply("The draft is waiting for approval.")
        return reply("Wrapping up.", [("update_ticket", {"ticket_id": tid, "status": "review", "result": "Drafted a reply. It waits in Approvals; nothing was sent."})])
    if step == 0 and "search_knowledge" in tools:
        return reply("Checking the knowledge base first.", [("search_knowledge", {"query": query})])
    if step == 1:
        if "request_human_approval" in tools:
            return reply("This needs a person to sign off.", [("request_human_approval", {
                "action_summary": f"Demo: hand off '{query}' to a licensed producer", "details": "Demo mode, synthetic data."})])
        m = re.search(r"delegate \(create_ticket\) only to: (\*|[A-Z]+-\d+)", req.system)
        me = re.search(r"agent ([A-Z]+-\d+) in the", req.system)
        target = m.group(1) if m else None
        if target == "*":  # may delegate to anyone: pick the first teammate named in the prompt
            desk = re.findall(r"- ([A-Z]+-\d+): [^\n]*\[front desk\]", req.system)
            others = [x for x in re.findall(r"\b([A-Z]{2,4}-\d{2})\b", req.system) if (not me or x != me.group(1)) and x not in desk]
            target = others[0] if others else None
        if "create_ticket" in tools and target and "Demo follow-up" not in first:
            return reply("Handing part of this to a teammate.", [("create_ticket", {
                "assignee": target, "title": f"Demo follow-up: {query}"[:120], "description": "Created in demo mode."})])
    if last["role"] == "tool_results" and step >= 3:
        return reply("Done. Demo mode: no model was called.")
    return reply("Wrapping up.", [("update_ticket", {"ticket_id": int(ticket.group(1)), "status": "done",
                                                    "result": "Demo mode: no model was called."})])


# ---------------------------------------------------------------- hiring model (demo mode)


def _section(text: str, start: str, end: str) -> str:
    m = re.search(re.escape(start) + r"(.*?)" + re.escape(end), text, re.S)
    return m.group(1).strip() if m else ""


def _sentences(text: str, n: int = 6) -> list[str]:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+|\n+", text) if len(p.strip()) > 3]
    return parts[:n]


def demo_staff(first: str, req: CompletionRequest, step: int) -> LLMResponse | None:
    """Job descriptions, training and briefings without a model: built from what the admin wrote."""
    if first.startswith("Company: ") and "Agent name:" in first:
        name = (re.search(r"Agent name: (.+)", first) or [None, "The agent"])[1]
        position = (re.search(r"Position: (.+)", first) or [None, "Specialist"])[1]
        context = _section(first, "<context>", "</context>")
        lines = _sentences(context) or [f"Do the work of a {position}."]
        short = f"{lines[0][:200]}" if context.strip() and context.strip() != "(none)" else f"Does the work of a {position} for YesFig."
        long = "\n".join([
            "## Purpose", f"{name} works as YesFig's {position}. (Demo mode wrote this from the hiring context; a model writes a fuller one.)",
            "", "## Responsibilities", *[f"- {x}" for x in lines],
            "", "## Inputs", "- Tickets assigned by the Officer, and outputs passed along the org board.",
            "", "## Outputs", "- A short result on each ticket, and a report with write_report when the work is larger.",
            "", "## Quality bar", "- Only facts from tools used in the run. Say what could not be checked.",
            "", "## Boundaries", "- Read-only on every connected system. Drafts, never sends.",
            "", "## When to escalate", "- Anything needing a licence, money, legal judgement or access goes to a person."])
        return reply(json.dumps({"short": short, "long": long}))
    if first.startswith("Training so far:"):
        admin = re.findall(r"### Admin \(chat\)\n(.+?)(?=\n### |\Z)", first, re.S)
        said = " ".join((admin[-1] if admin else "").split())[:220]
        return reply(f"Understood: {said} I will work that way once you update my instructions. "
                     "Question: where should I send the result, and in what format? (Demo mode reply.)")
    if first.startswith("Training material for "):
        current = _section(req.system, "## Your current instructions", "## Your current triggers")
        current = re.sub(r"^\(version \d+\)\n", "", current).strip()
        try:
            triggers = json.loads(_section(req.system, "## Your current triggers\n", "\n\n## Plugins") or "[]")
        except ValueError:
            triggers = []
        taught = []
        for block in re.split(r"\n(?=### )", first.split("\n\n", 1)[-1]):
            head, _, body = block.partition("\n")
            if "You (chat)" in head or not body.strip() or body.startswith("["):
                continue
            taught += [f"{x} ({head.lstrip('# ').strip()})" for x in _sentences(body, 4)]
        for m in re.finditer(r"emails? from (?:the )?([a-z0-9.-]+\.[a-z]{2,})(?: domain)?", first, re.I):
            dom = m.group(1).lower()
            if not any(dom in json.dumps(t) for t in triggers):
                triggers.append({"description": f"Email from a {dom} address", "kind": ["email.received"],
                                 "where": {"from": "@" + re.escape(dom) + "$"}})
        instructions = (current if current and current != "(none yet)" else "## Purpose and scope\nDo the job in my job description.")
        instructions += "\n\n## Taught in training\n" + "\n".join(f"- {x}" for x in taught[:30])
        summary = "\n".join([f"- Learned: {x}" for x in taught[:5]] + [f"- Starts by itself on: {t['description']}" for t in triggers[-2:]]) \
            or "- No new instructions found in this training."
        return reply(json.dumps({"summary": summary + "\n- (Demo mode: built without a model.)", "instructions": instructions,
                                 "triggers": triggers, "questions": []}))
    if first.startswith("This is part ") and "training material" in first:
        return reply("\n".join(f"- {x}" for x in _sentences(_section(first, "<material>", "</material>"), 12)))
    if first.startswith("Write the team briefing now."):
        if step == 0 and any(t.name == "get_dashboard" for t in req.tools):
            return reply("Reading the dashboard.", [("get_dashboard", {})])
        results = [str(r.get("content", "")) for e in req.transcript if e["role"] == "tool_results" for r in e.get("results", [])]
        try:
            d = json.loads(results[-1]) if results else {}
        except ValueError:
            d = {}
        k = d.get("kpis", {})
        att = d.get("attention", [])
        outs = d.get("outputs", [])
        brief = {
            "headline": f"Demo mode: {k.get('open', 0)} open, {k.get('done_today', 0)} finished today, {k.get('blocked', 0)} blocked.",
            "status": "off_track" if k.get("blocked") else "watch" if k.get("waiting_on_people") else "on_track",
            "decisions": [{"title": a.get("title"), "why": f"{a.get('kind')}{', ' + a['who'] if a.get('who') else ''}",
                           "priority": "high" if a.get("kind") in ("blocked", "approval") else "medium",
                           **({"ticket_id": a["ticket_id"]} if a.get("ticket_id") else {})} for a in att[:5]],
            "moved": [f"#{o['ticket_id']} {o['title']} ({o['who']}, {o['status']})" for o in outs[:5]],
            "risks": [{"title": f"#{a['ticket_id']} {a['title']}", "why": a.get("detail", "")[:200], "priority": "high"}
                      for a in att if a.get("kind") == "blocked"][:5],
        }
        return reply(json.dumps(brief))
    return None
