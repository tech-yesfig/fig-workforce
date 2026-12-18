"""Reports people can act on at a glance.

A report is stored as markdown (Report.body_md), with visual blocks in fenced code blocks whose language names the
block: ```summary, ```kpis, ```decisions, ```findings, ```chart and ```table, each holding one JSON value. The office
draws them as a status line, number tiles, decision cards with actions, a findings list, charts and tables with
status chips and links to the request or approval. Anything long goes under a "## Details" heading, which the
office folds away.

Agents never write these blocks by hand: write_report takes structured fields and `compose` builds the markdown,
so every report has the same shape. The Reporter's briefing gets its numbers and charts from the live dashboard.
"""

from __future__ import annotations

import json
import re
from typing import Any

STATUSES = ("on_track", "watch", "off_track")
LEVELS = ("good", "watch", "bad", "unknown")
PRIORITIES = ("high", "medium", "low")
CHARTS = ("bar", "line", "donut")
ROW_LINKS = ("ticket_id", "approval_id", "agent_id")


def _s(v: Any, n: int) -> str:
    return " ".join(str(v or "").split())[:n]


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and abs(f) < 1e15 else None


def _pick(v: Any, allowed: tuple[str, ...], default: str) -> str:
    v = str(v or "").strip().lower().replace(" ", "_").replace("-", "_")
    return v if v in allowed else default


def block(kind: str, data: Any) -> str:
    # JSON never contains a line that starts with ``` once dumped on one line, so the fence cannot break.
    return f"```{kind}\n{json.dumps(data, ensure_ascii=False)}\n```"


def clean_kpis(items: Any) -> list[dict[str, Any]]:
    out = []
    for k in (items if isinstance(items, list) else [])[:8]:
        if not isinstance(k, dict) or not _s(k.get("label"), 60):
            continue
        value = k.get("value")
        out.append({"label": _s(k.get("label"), 60),
                    "value": value if isinstance(value, (int, float)) and not isinstance(value, bool) else _s(value, 24) or "—",
                    "target": _s(k.get("target"), 40), "status": _pick(k.get("status"), LEVELS, "unknown"),
                    "note": _s(k.get("note"), 120)})
    return out


def clean_decisions(items: Any) -> list[dict[str, Any]]:
    out = []
    for d in (items if isinstance(items, list) else [])[:6]:
        if not isinstance(d, dict) or not _s(d.get("title"), 160):
            continue
        out.append({"title": _s(d.get("title"), 160), "why": _s(d.get("why"), 400),
                    "recommended": _s(d.get("recommended"), 300),
                    "options": [_s(o, 120) for o in (d.get("options") or [])[:4] if _s(o, 120)] if isinstance(d.get("options"), list) else [],
                    "priority": _pick(d.get("priority"), PRIORITIES, "medium"), "ticket_id": _int(d.get("ticket_id")),
                    "approval_id": _int(d.get("approval_id"))})
    return out


def _int(v: Any) -> int | None:
    return v if isinstance(v, int) and not isinstance(v, bool) and v > 0 else None


def _cell(v: Any) -> Any:
    """A table cell: a number, short text, or {"text", "status"} drawn as a status chip."""
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, (int, float)):
        return v if _num(v) is not None else ""
    if isinstance(v, dict):
        cell: dict[str, Any] = {"text": _s(v.get("text") if v.get("text") is not None else v.get("value"), 120)}
        if v.get("status"):
            cell["status"] = _pick(v.get("status"), LEVELS, "unknown")
        return cell
    return _s(v, 200)


def clean_table(t: Any) -> dict[str, Any] | None:
    """A small table: named columns, rows of cells, and per row an optional link to a request, approval or agent."""
    if not isinstance(t, dict) or not isinstance(t.get("columns"), list) or not isinstance(t.get("rows"), list):
        return None
    cols = [_s(c, 40) for c in t["columns"][:8]]
    if not cols:
        return None
    rows = []
    for r in t["rows"][:40]:
        cells, link = (r.get("cells"), r) if isinstance(r, dict) else (r, {})
        if not isinstance(cells, list):
            continue
        row: dict[str, Any] = {"cells": [_cell(c) for c in cells[: len(cols)]]}
        for key in ROW_LINKS:
            if key == "agent_id" and isinstance(link.get(key), str) and link[key]:
                row[key] = _s(link[key], 60)
            elif _int(link.get(key)):
                row[key] = link[key]
        rows.append(row)
    if not rows:
        return None
    out: dict[str, Any] = {"title": _s(t.get("title"), 100), "columns": cols, "rows": rows}
    if t.get("live"):
        out["live"] = True  # the dashboard already shows this table live; it hides the copy inside the briefing
    return out


def clean_findings(items: Any) -> list[dict[str, Any]]:
    out = []
    for f in (items if isinstance(items, list) else [])[:12]:
        if not isinstance(f, dict) or not _s(f.get("title"), 160):
            continue
        out.append({"title": _s(f.get("title"), 160), "priority": _pick(f.get("priority"), PRIORITIES, "medium"),
                    "confidence": _s(f.get("confidence"), 40), "evidence": _s(f.get("evidence"), 600),
                    "next_step": _s(f.get("next_step"), 400)})
    return out


def clean_chart(c: Any) -> dict[str, Any] | None:
    if not isinstance(c, dict):
        return None
    labels = [_s(x, 40) for x in (c.get("labels") or [])[:60]] if isinstance(c.get("labels"), list) else []
    series = []
    for s in (c.get("series") or [])[:4] if isinstance(c.get("series"), list) else []:
        if isinstance(s, dict) and isinstance(s.get("values"), list):
            vals = [_num(v) for v in s["values"][: len(labels) or 60]]
            series.append({"name": _s(s.get("name"), 40), "values": [v if v is not None else 0 for v in vals]})
    if not labels or not series:
        return None
    return {"type": _pick(c.get("type"), CHARTS, "bar"), "title": _s(c.get("title"), 100), "unit": _s(c.get("unit"), 12),
            "labels": labels, "series": series}


def compose(summary: str, status: str = "", kpis: Any = None, decisions: Any = None, findings: Any = None,
            charts: Any = None, details: str = "", tables: Any = None) -> str:
    parts = [block("summary", {"text": _s(summary, 400), "status": _pick(status, STATUSES, "watch") if status else ""})]
    if k := clean_kpis(kpis):
        parts.append(block("kpis", k))
    if d := clean_decisions(decisions):
        parts.append("## Decisions\n\n" + block("decisions", d))
    for c in (charts if isinstance(charts, list) else [])[:4]:
        if cc := clean_chart(c):
            parts.append(block("chart", cc))
    for t in (tables if isinstance(tables, list) else [])[:4]:
        if tt := clean_table(t):
            parts.append(block("table", tt))
    if f := clean_findings(findings):
        parts.append("## Findings\n\n" + block("findings", f))
    details = (details or "").strip()
    if details:
        # Headings inside the details stay below the fold: demote them so "## Details" stays the only top one.
        details = re.sub(r"^(#{1,2})\s", "### ", details, flags=re.M)
        parts.append("## Details\n\n" + details[:30000])
    return "\n\n".join(parts)


def report_body(args: dict[str, Any]) -> str:
    """write_report's fields as stored markdown. A plain body_markdown (older callers) is kept as the details."""
    summary = args.get("summary") or ""
    if not summary and args.get("body_markdown"):
        first = next((ln.strip("#*- ").strip() for ln in str(args["body_markdown"]).splitlines() if ln.strip("#*- ").strip()), "")
        summary = first
    return compose(summary, args.get("status", ""), args.get("kpis"), args.get("decisions"), args.get("findings"),
                   args.get("charts"), args.get("details_markdown") or args.get("body_markdown") or "", args.get("tables"))


def _short_day(iso: str) -> str:
    return iso[5:].replace("-", "/") if len(iso) >= 10 else iso


def briefing_body(data: dict[str, Any], answer: str) -> str:
    """The Reporter's briefing: its judgement (headline, decisions, what moved, risks) from its answer, and every
    number and chart from the dashboard, so no figure is ever made up."""
    j: dict[str, Any] = {}
    text = answer.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if m:
        try:
            parsed = json.loads(m.group(0))
            j = parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            j = {}
    k = data.get("kpis", {})
    blocked, waiting = int(k.get("blocked", 0)), int(k.get("waiting_on_people", 0))
    kpis = [
        {"label": "Open", "value": k.get("open", 0), "status": "unknown", "note": f"{k.get('in_progress', 0)} in progress"},
        {"label": "Waiting on you", "value": waiting, "status": "bad" if waiting else "good",
         "note": f"{k.get('in_review', 0)} to review"},
        {"label": "Blocked", "value": blocked, "status": "bad" if blocked else "good"},
        {"label": "Done today", "value": k.get("done_today", 0), "status": "good" if k.get("done_today") else "unknown",
         "note": f"{k.get('done_7d', 0)} this week"},
        {"label": "Spend today", "value": f"${float(k.get('spend_today_usd', 0)):.2f}", "status": "unknown",
         "note": f"${float(k.get('spend_7d_usd', 0)):.2f} this week"},
    ]
    flow = data.get("flow") or []
    charts = []
    if any(d.get("opened") or d.get("done") for d in flow):
        charts.append({"type": "bar", "title": "Work opened and finished, last 14 days", "labels": [_short_day(d["day"]) for d in flow],
                       "series": [{"name": "Opened", "values": [d.get("opened", 0) for d in flow]},
                                  {"name": "Done", "values": [d.get("done", 0) for d in flow]}]})
    agents = [a for a in data.get("agents") or [] if a.get("open") or a.get("done_7d")]
    if agents:
        charts.append({"type": "bar", "title": "Load by agent", "labels": [a["name"] for a in agents],
                       "series": [{"name": "Open", "values": [a.get("open", 0) for a in agents]},
                                  {"name": "Done this week", "values": [a.get("done_7d", 0) for a in agents]}]})
    status = j.get("status") or ("off_track" if blocked else "watch" if waiting else "on_track")
    headline = j.get("headline") or (text.splitlines()[0].strip("#*- ") if text and not m else "") or \
        f"{k.get('open', 0)} open, {k.get('done_today', 0)} done today, {blocked} blocked."
    findings = [{"title": r.get("title") if isinstance(r, dict) else r, "priority": (r.get("priority") if isinstance(r, dict) else "") or "high",
                 "evidence": r.get("why", "") if isinstance(r, dict) else ""} for r in (j.get("risks") or [])[:8]]
    moved = [f"- {_s(x, 300)}" for x in (j.get("moved") or [])[:8] if _s(x, 300)]
    details = ("### What moved\n\n" + "\n".join(moved)) if moved else ""
    if not j and text:
        details = text  # the model did not answer in JSON: keep its words below the fold
    return compose(headline, status, kpis, j.get("decisions"), findings, charts, details, briefing_tables(data))


ATTENTION = {"blocked": ("Blocked", "bad"), "question": ("Question", "watch"), "approval": ("Approval", "watch"),
             "drafts": ("Drafts", "watch"), "hiring": ("Hiring", "bad"), "plugin": ("Plugin", "bad")}
OUTPUT = {"done": ("Done", "good"), "review": ("To review", "watch")}


def briefing_tables(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Tables built from the dashboard, never by the model: what waits on a person and what was finished, each row
    linked to its request or approval so the reader can act from the briefing."""
    tables = []
    waiting = []
    for a in (data.get("attention") or [])[:12]:
        label, level = ATTENTION.get(a.get("kind"), (str(a.get("kind") or ""), "unknown"))
        title = f"#{a['ticket_id']} {a.get('title', '')}" if a.get("ticket_id") else a.get("title", "")
        row = {"cells": [{"text": label, "status": level}, title, a.get("who") or ""]}
        if a.get("ticket_id"):
            row["ticket_id"] = a["ticket_id"]
        if a.get("approval_id"):
            row["approval_id"] = a["approval_id"]
        waiting.append(row)
    if waiting:
        tables.append({"title": "Waiting on a person", "columns": ["Kind", "What", "Who"], "rows": waiting, "live": True})
    done = []
    for o in (data.get("outputs") or [])[:8]:
        label, level = OUTPUT.get(o.get("status"), (str(o.get("status") or ""), "unknown"))
        done.append({"cells": [{"text": label, "status": level}, f"#{o.get('ticket_id')} {o.get('title', '')}", o.get("who") or ""],
                     "ticket_id": o.get("ticket_id")})
    if done:
        tables.append({"title": "Finished lately", "columns": ["State", "Work", "Who"], "rows": done, "live": True})
    return tables
