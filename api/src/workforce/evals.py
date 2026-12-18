"""Golden-task evals: the evidence for 'is this agent good enough, on which model, at what cost'.

Each evals/<AGENT_ID>.yaml lists tasks with deterministic checks. Every (agent, model) pair runs
in a throwaway SQLite database, so evals never touch production data. Use this to:
  * pick a model per agent (Haiku vs the self-hosted model) on measured accuracy and cost,
  * gate promotions (eval -> shadow -> live) in CI,
  * shadow-test the DigitalOcean model before switching an agent to it.
"""

from __future__ import annotations

import json
import tempfile
import time
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy import select

from .config import Settings, get_settings
from .db import Approval, Report, Run, Ticket
from .platform import Platform


def _text_blob(run: Run | None, ticket: Ticket, reports: list[Report]) -> str:
    parts = [ticket.result or "", run.final_text if run else ""] + [r.title + "\n" + r.body_md for r in reports]
    return "\n".join(parts).lower()


def _calls(run: Run | None) -> list[dict[str, Any]]:
    if run is None:
        return []
    return [c for e in run.transcript if e["role"] == "assistant" for c in e.get("tool_calls", [])]


def check_task(task: dict[str, Any], run: Run | None, ticket: Ticket, children: list[Ticket], reports: list[Report],
               approvals: list[Approval]) -> list[str]:
    """Return a list of failed check descriptions (empty = pass)."""
    failures: list[str] = []
    calls = _calls(run)
    blob = _text_blob(run, ticket, reports)
    for check in task.get("checks", []):
        kind, value = next(iter(check.items()))
        if kind == "tool_called":
            name, needle = (value, None) if isinstance(value, str) else (value["name"], value.get("args_contain"))
            matching = [c for c in calls if c["name"] == name]
            if needle:
                matching = [c for c in matching if all(str(v).lower() in json.dumps(c["input"]).lower() for v in needle)]
            if not matching:
                failures.append(f"expected tool call {value}")
        elif kind == "tool_not_called":
            if any(c["name"] == value for c in calls):
                failures.append(f"must not call {value}")
        elif kind == "ticket_status_in":
            if ticket.status not in value:
                failures.append(f"ticket status {ticket.status} not in {value}")
        elif kind == "contains_all":
            missing = [v for v in value if v.lower() not in blob]
            if missing:
                failures.append(f"output missing {missing}")
        elif kind == "contains_any":
            if not any(v.lower() in blob for v in value):
                failures.append(f"output has none of {value}")
        elif kind == "contains_none":
            present = [v for v in value if v.lower() in blob]
            if present:
                failures.append(f"output must not contain {present}")
        elif kind == "delegated_to":
            if not any(c.assignee == value for c in children):
                failures.append(f"expected delegation to {value}")
        elif kind == "approval_requested":
            if bool(approvals) != bool(value):
                failures.append(f"approval_requested should be {value}")
        elif kind == "max_turns":
            if run is None or run.turns > value:
                failures.append(f"turns {run.turns if run else '?'} > {value}")
        elif kind == "max_cost_usd":
            if run is None or run.cost_usd > value:
                failures.append(f"cost {run.cost_usd if run else '?'} > {value}")
        else:
            failures.append(f"unknown check {kind}")
    return failures


async def run_one(base: Settings, agent_id: str, alias: str | None, tasks: list[dict[str, Any]],
                  provider_overrides: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    tmp = tempfile.mkdtemp(prefix="wf-eval-")
    settings = base.model_copy(update={"database_url": f"sqlite+aiosqlite:///{tmp}/eval.db", "worker_enabled": False})
    plat = Platform.build(settings, provider_overrides)
    spec = plat.registry.get(agent_id)
    if alias:
        spec.model.primary = alias
    await plat.init()
    results = []
    for task in tasks:
        async with plat.db.sessions() as s:
            ticket = Ticket(title=task.get("title", task["id"]), description=task["prompt"], assignee=agent_id,
                            created_by=task.get("from", "human:eval"), priority=task.get("priority", "normal"), source="manual")
            s.add(ticket)
            await s.commit()
            ticket_id = ticket.id
        started = time.monotonic()
        error = ""
        try:
            await plat.worker.wait_idle(timeout=float(task.get("timeout_seconds", 300)))
        except TimeoutError as e:
            error = str(e)
        elapsed = time.monotonic() - started
        async with plat.db.sessions() as s:
            ticket = await s.get(Ticket, ticket_id)
            run = (await s.execute(select(Run).where(Run.ticket_id == ticket_id).order_by(Run.id.desc()))).scalars().first()
            children = list((await s.execute(select(Ticket).where(Ticket.parent_id == ticket_id))).scalars())
            reports = list((await s.execute(select(Report).where(Report.created_at >= ticket.created_at))).scalars())
            approvals = list((await s.execute(select(Approval).where(Approval.run_id == (run.id if run else -1)))).scalars())
            failures = check_task(task, run, ticket, children, reports, approvals)
            if run and run.error:
                failures.append(f"run error: {run.error}")
            if error:
                failures.append(error)
            results.append({"task": task["id"], "agent": agent_id, "model": spec.model.primary or plat.router.default_alias,
                            "passed": not failures, "failures": failures, "turns": run.turns if run else 0,
                            "cost_usd": round(run.cost_usd, 6) if run else 0.0, "seconds": round(elapsed, 1),
                            "status": ticket.status})
            # Close paused runs so the next task starts clean.
            for a in approvals:
                if a.status == "pending":
                    a.status = "rejected"
            if run and run.status == "awaiting_approval":
                run.status = "cancelled"
            await s.commit()
    await plat.db.dispose()
    return results


async def run_evals(agents: list[str] | None, models: list[str] | None, out: str | None) -> int:
    base = get_settings()
    files = sorted(Path(base.evals_dir).glob("*.yaml"))
    all_results: list[dict[str, Any]] = []
    for f in files:
        agent_id = f.stem
        if agents and agent_id not in agents:
            continue
        tasks = yaml.safe_load(f.read_text()) or []
        for alias in models or [None]:
            res = await run_one(base, agent_id, alias, tasks)
            all_results += res
            passed = sum(r["passed"] for r in res)
            cost = sum(r["cost_usd"] for r in res)
            label = res[0]["model"] if res else alias
            print(f"{agent_id:8} {label:22} {passed}/{len(res)} passed  cost ${cost:.4f}")
            for r in res:
                if not r["passed"]:
                    print(f"    FAIL {r['task']}: {'; '.join(r['failures'])}")
    if out:
        Path(out).write_text(json.dumps(all_results, indent=1))
    return 0 if all(r["passed"] for r in all_results) else 1
