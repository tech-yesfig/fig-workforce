"""Runtime tests. They use ScriptedProvider in place of Claude: no network calls, no cost."""

from __future__ import annotations

import json

from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from workforce.config import ROOT, Settings
from workforce.db import Approval, AuditLog, ChatMessage, Report, Run, ScheduleState, Ticket, UsageEntry
from workforce.llm.anthropic_provider import AnthropicProvider
from workforce.llm.openai_compat_provider import OpenAICompatibleProvider
from workforce.llm.scripted_provider import ScriptedProvider, reply
from workforce.platform import Platform
from workforce.runtime.loop import effective_tier, needs_approval
from workforce.runtime.tools import TOOLS, ToolContext, ToolInputError, fetch_webpage


def make_settings(tmp_path: Path, **kw) -> Settings:
    kw.setdefault("auth_required", False)  # sign-in has its own tests (test_auth.py)
    kw.setdefault("playtest_dir", tmp_path / "playtests")
    return Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/t.db", worker_enabled=False, **kw)


async def make_platform(tmp_path: Path, provider: ScriptedProvider, **kw) -> Platform:
    plat = Platform.build(make_settings(tmp_path, **kw), {"anthropic": provider})
    await plat.init()
    return plat


async def add_ticket(plat: Platform, assignee: str, title: str = "Test task", description: str = "") -> int:
    async with plat.db.sessions() as s:
        t = Ticket(title=title, description=description, assignee=assignee, created_by="human:test")
        s.add(t)
        await s.commit()
        return t.id


async def test_ticket_runs_to_done_and_costs_are_recorded(tmp_path):
    provider = ScriptedProvider([
        reply("Looking.", [("search_knowledge", {"query": "bug severity"})]),
        reply("", [("update_ticket", {"ticket_id": 1, "status": "done", "result": "Triaged as S2."})]),
        reply("Finished."),
    ])
    plat = await make_platform(tmp_path, provider)
    tid = await add_ticket(plat, "GAM-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        ticket = await s.get(Ticket, tid)
        run = (await s.execute(select(Run))).scalar_one()
        usage = (await s.execute(select(UsageEntry))).scalars().all()
    assert ticket.status == "done" and ticket.result == "Triaged as S2."
    assert run.status == "completed" and run.turns == 3
    assert len(usage) == 3
    # haiku price: 100 in * 0.10 + 20 out * 0.50 per 1M tokens, per call
    assert run.cost_usd == pytest.approx(3 * (100 * 0.10 + 20 * 0.50) / 1e6)
    # the knowledge base was searched and returned the QA standards document
    tool_result = run.transcript[2]["results"][0]["content"]
    assert "gaming/qa-standards.md" in tool_result
    # system prompt carries the global rules and stays free of volatile data
    assert "Never invent figures" in provider.requests[0].system
    assert "Current time" not in provider.requests[0].system


async def test_delegation_respects_org_chart(tmp_path):
    provider = ScriptedProvider([
        reply("", [("create_ticket", {"assignee": "ENG-01", "title": "Review", "description": "x"})]),  # not allowed for MKT-03
        reply("", [("create_ticket", {"assignee": "BD-02", "title": "Competitor scan", "description": "Find 3 competitors"})]),
        reply("Delegated."),
    ])
    plat = await make_platform(tmp_path, provider)
    parent = await add_ticket(plat, "MKT-03")
    async with plat.db.sessions() as s:
        await s.execute(select(Ticket))
    await plat.worker.pickup_tickets()
    await plat.worker.dispatch()
    await __import__("asyncio").gather(*plat.worker._tasks.values())
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run).where(Run.agent_id == "MKT-03"))).scalar_one()
        children = (await s.execute(select(Ticket).where(Ticket.parent_id == parent))).scalars().all()
    first = run.transcript[2]["results"][0]
    assert first["is_error"] and "may delegate only to" in first["content"]
    assert [c.assignee for c in children] == ["BD-02"]


async def test_approval_pauses_and_resumes(tmp_path):
    provider = ScriptedProvider([
        reply("Need sign-off.", [("request_human_approval", {"action_summary": "Send intake questions", "details": "3 questions"})]),
        reply("", [("update_ticket", {"ticket_id": 1, "status": "done", "result": "Questions approved and handed off."})]),
        reply("Done."),
    ])
    plat = await make_platform(tmp_path, provider)
    tid = await add_ticket(plat, "INS-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        approval = (await s.execute(select(Approval))).scalar_one()
        assert (await s.get(Ticket, tid)).status == "awaiting_approval"
    assert approval.tier == "T2" and approval.tool_input["action_summary"] == "Send intake questions"
    await plat.runner.resolve_approval(approval.id, True, "human:principal", "ok")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run))).scalar_one()
        ticket = await s.get(Ticket, tid)
    assert run.status == "completed" and ticket.status == "done"
    assert "APPROVED" in run.transcript[2]["results"][0]["content"]
    with pytest.raises(ValueError):
        await plat.runner.resolve_approval(approval.id, False, "human:x")


async def test_rejection_is_returned_to_the_agent(tmp_path):
    provider = ScriptedProvider([
        reply("", [("request_human_approval", {"action_summary": "Publish page", "details": "..."})]),
        reply("Understood, not publishing."),
    ])
    plat = await make_platform(tmp_path, provider)
    await add_ticket(plat, "INS-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        approval = (await s.execute(select(Approval))).scalar_one()
    await plat.runner.resolve_approval(approval.id, False, "human:principal", "not now")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run))).scalar_one()
    result = run.transcript[2]["results"][0]
    assert result["is_error"] and "REJECTED" in result["content"] and "not now" in result["content"]
    assert run.status == "completed"


async def test_daily_budget_blocks_agent(tmp_path):
    provider = ScriptedProvider(default=lambda req: reply("", [("list_my_tickets", {})]))
    plat = await make_platform(tmp_path, provider)
    plat.registry.get("FIN-02").limits.daily_budget_usd = 0.00002  # about two scripted calls
    tid = await add_ticket(plat, "FIN-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run))).scalar_one()
        ticket = await s.get(Ticket, tid)
    assert run.status == "budget_blocked" and "daily budget" in run.error
    assert ticket.status == "blocked"


async def test_data_policy_blocks_external_model(tmp_path):
    external = ScriptedProvider([reply("should not run")])
    external.external = True
    plat = await make_platform(tmp_path, external)
    plat.registry.get("INS-02").data_policy.allow_external_llm = False
    await add_ticket(plat, "INS-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run))).scalar_one()
    assert run.status == "failed" and "self-hosted" in run.error
    assert external.requests == []


async def test_untrusted_content_escalates_shared_writes(tmp_path):
    plat = await make_platform(tmp_path, ScriptedProvider())
    agent = plat.registry.get("MKT-03")
    assert effective_tier(agent, TOOLS["create_ticket"], tainted=False) == "T1"
    assert effective_tier(agent, TOOLS["create_ticket"], tainted=True) == "T2"
    assert effective_tier(agent, TOOLS["write_report"], tainted=True) == "T1"  # output for humans only
    assert needs_approval(agent, "T2") and not needs_approval(agent, "T1")


async def test_ssrf_guard_blocks_internal_addresses(tmp_path):
    plat = await make_platform(tmp_path, ScriptedProvider())
    async with plat.db.sessions() as s:
        ctx = ToolContext(session=s, agent=plat.registry.get("BD-02"), run=Run(agent_id="BD-02"), registry=plat.registry, bus=plat.bus)
        for url in ["http://127.0.0.1:8000/api/office", "http://169.254.169.254/metadata/v1/", "file:///etc/passwd", "http://localhost/"]:
            with pytest.raises(ToolInputError):
                await fetch_webpage(ctx, {"url": url})


async def test_chat_reply_is_posted(tmp_path):
    plat = await make_platform(tmp_path, ScriptedProvider([reply("Hi, I'm the Ops Lead.")]))
    from workforce.runtime.worker import start_chat_run

    await start_chat_run(plat.db, plat.registry, plat.bus, plat.settings, "EXE-01", "Who are you?", "human:jeb")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        msgs = (await s.execute(select(ChatMessage).order_by(ChatMessage.id))).scalars().all()
    assert [(m.role, m.text) for m in msgs] == [("human", "Who are you?"), ("agent", "Hi, I'm the Ops Lead.")]


async def test_schedule_fires_once_per_slot(tmp_path):
    plat = await make_platform(tmp_path, ScriptedProvider())
    t0 = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)  # Monday 06:00 Chicago
    assert await plat.worker.fire_schedules(t0) == 0  # first sight only records state
    assert await plat.worker.fire_schedules(t0 + timedelta(hours=1, minutes=1)) == 1  # 07:01 -> EXE-01 digest
    assert await plat.worker.fire_schedules(t0 + timedelta(hours=1, minutes=2)) == 0
    assert await plat.worker.fire_schedules(t0 + timedelta(hours=1, minutes=31)) == 1  # 07:31 -> FIN-02 spend check
    async with plat.db.sessions() as s:
        titles = [t.title for t in (await s.execute(select(Ticket).order_by(Ticket.id))).scalars()]
        assert (await s.execute(select(ScheduleState))).scalars().all()
    assert titles == ["Daily workforce digest", "Daily AI spend check"]


async def test_audit_chain_is_linked(tmp_path):
    plat = await make_platform(tmp_path, ScriptedProvider([reply("", [("write_report", {"title": "R", "body_markdown": "b"})]), reply("ok")]))
    await add_ticket(plat, "BD-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        rows = (await s.execute(select(AuditLog).order_by(AuditLog.id))).scalars().all()
        assert (await s.execute(select(Report))).scalar_one().title == "R"
    assert len(rows) >= 1 and rows[0].prev_hash == ""
    for prev, row in zip(rows, rows[1:]):
        assert row.prev_hash == prev.hash


def test_anthropic_conversion_replays_native_blocks():
    p = AnthropicProvider(api_key="test-key")
    native = [{"type": "thinking", "thinking": "", "signature": "sig"}, {"type": "tool_use", "id": "t1", "name": "x", "input": {}}]
    transcript = [
        {"role": "user", "text": "hi"},
        {"role": "assistant", "text": "", "tool_calls": [{"id": "t1", "name": "x", "input": {}}],
         "native": {"provider": "anthropic", "model": "claude-haiku-5-5", "content": native}},
        {"role": "tool_results", "results": [{"tool_call_id": "t1", "content": "r", "is_error": False}]},
    ]
    same = p._messages("claude-haiku-5-5", transcript)
    assert same[1]["content"] == native  # thinking block passed back unchanged
    other = p._messages("claude-sonnet-5-5", transcript)
    assert other[1]["content"] == [{"type": "tool_use", "id": "t1", "name": "x", "input": {}}]
    assert same[2]["content"][0] == {"type": "tool_result", "tool_use_id": "t1", "content": "r", "is_error": False}


def test_openai_compatible_conversion():
    msgs = OpenAICompatibleProvider._messages("sys", [
        {"role": "user", "text": "hi"},
        {"role": "assistant", "text": "", "tool_calls": [{"id": "c1", "name": "x", "input": {"a": 1}}]},
        {"role": "tool_results", "results": [{"tool_call_id": "c1", "content": "bad", "is_error": True}]},
    ])
    assert msgs[0] == {"role": "system", "content": "sys"}
    assert msgs[2]["tool_calls"][0]["function"] == {"name": "x", "arguments": '{"a": 1}'}
    assert msgs[3] == {"role": "tool", "tool_call_id": "c1", "content": "ERROR: bad"}


async def test_api_smoke(tmp_path):
    from workforce.main import create_app

    plat = await make_platform(tmp_path, ScriptedProvider())
    app = create_app(plat.settings, plat)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        office = (await client.get("/api/office")).json()
        assert {a["id"] for a in office["agents"]} == {"EXE-00", "EXE-01", "EXE-02", "GAM-01", "GAM-02", "MKT-03", "INS-02", "ENG-01", "FIN-02", "BD-02"}
        assert office["agents"][0]["model"] == "claude-haiku-5-5"
        created = (await client.post("/api/tickets", json={"title": "Hello", "assignee": "EXE-01"})).json()
        assert created["status"] == "todo"
        assert (await client.post("/api/tickets", json={"title": "Bad", "assignee": "NOPE"})).status_code == 404
        assert (await client.post("/api/agents/ENG-01/chat", json={"text": "What can you review?"})).json()["run_id"] > 0
        paused = (await client.post("/api/agents/ENG-01/pause")).json()
        assert paused["enabled"] is False
        assert (await client.post("/api/agents/ENG-01/resume")).json()["enabled"] is True
        assert (await client.post("/api/agents/ENG-01/explode")).status_code in (404, 405)


async def test_api_token_required_when_set(tmp_path):
    from workforce.main import create_app

    plat = await make_platform(tmp_path, ScriptedProvider(), api_token="s3cret")
    app = create_app(plat.settings, plat)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        assert (await client.get("/api/office")).status_code == 401
        assert (await client.get("/api/office", headers={"Authorization": "Bearer s3cret"})).status_code == 200


def test_agent_specs_and_evals_exist():
    for agent in ["EXE-01", "GAM-02", "MKT-03", "INS-02", "ENG-01", "FIN-02", "BD-02"]:
        assert (ROOT / "api" / "tests" / "fixtures" / "evals" / f"{agent}.yaml").exists(), agent


async def test_demo_mode_exercises_delegation_and_approval(tmp_path):
    from workforce.llm.scripted_provider import demo_script

    plat = await make_platform(tmp_path, ScriptedProvider(default=demo_script), force_model="haiku")
    exe = await add_ticket(plat, "EXE-01", "Plan the week")
    ins = await add_ticket(plat, "INS-02", "Qualify synthetic lead")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        assert (await s.get(Ticket, exe)).status == "done"
        child = (await s.execute(select(Ticket).where(Ticket.parent_id == exe))).scalars().all()
        assert len(child) == 1 and child[0].title.startswith("Demo follow-up")
        assert (await s.get(Ticket, ins)).status == "awaiting_approval"
        assert (await s.execute(select(Approval))).scalar_one().agent_id == "INS-02"


async def test_selfhosted_model_runs_an_agent_end_to_end(tmp_path):
    """The DigitalOcean path: an OpenAI-compatible (vLLM) endpoint, faked here with httpx.MockTransport."""
    import json as _json

    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if len(seen) == 1:
            args = _json.dumps({"ticket_id": 1, "status": "done", "result": "Handled on the self-hosted model."})
            msg = {"role": "assistant", "content": None,
                   "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "update_ticket", "arguments": args}}]}
            finish = "tool_calls"
        else:
            msg, finish = {"role": "assistant", "content": "Done."}, "stop"
        return httpx.Response(200, json={"id": "x", "object": "chat.completion", "created": 0, "model": "workforce-default",
                                         "choices": [{"index": 0, "message": msg, "finish_reason": finish}],
                                         "usage": {"prompt_tokens": 50, "completion_tokens": 10, "total_tokens": 60}})

    provider = OpenAICompatibleProvider("do-gpu", "http://10.124.0.5:8000/v1", "test-key",
                                        http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    plat = Platform.build(make_settings(tmp_path, force_model="qwen-selfhosted"), {"do-gpu": provider})
    await plat.init()
    plat.registry.get("INS-02").data_policy.allow_external_llm = False  # real customer data allowed only here
    tid = await add_ticket(plat, "INS-02")
    await plat.worker.wait_idle()
    async with plat.db.sessions() as s:
        ticket = await s.get(Ticket, tid)
        run = (await s.execute(select(Run))).scalar_one()
    assert ticket.status == "done" and ticket.result == "Handled on the self-hosted model."
    assert run.status == "completed" and run.model_alias == "qwen-selfhosted" and run.cost_usd == 0
    first = _json.loads(seen[0].content)
    assert first["model"] == "workforce-default" and first["messages"][0]["role"] == "system"
    assert any(t["function"]["name"] == "update_ticket" for t in first["tools"])
    assert seen[0].headers["authorization"] == "Bearer test-key"
    second = _json.loads(seen[1].content)
    assert second["messages"][-1] == {"role": "tool", "tool_call_id": "c1", "content": second["messages"][-1]["content"]}


async def test_openai_luna_alias_sends_openai_params_and_is_external(tmp_path, monkeypatch):
    """OpenAI interim path: max_completion_tokens + reasoning_effort none, priced, blocked for no-external agents."""
    import json as _json

    import openai
    import yaml

    from workforce.llm.openai_compat_provider import from_config

    cfg = yaml.safe_load((ROOT / "config" / "models.yaml").read_text())
    assert cfg["models"]["luna"]["model"] == "gpt-6-luna" and cfg["providers"]["openai"]["external"] is True
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"id": "x", "object": "chat.completion", "created": 0, "model": "gpt-6-luna",
                                         "choices": [{"index": 0, "message": {"role": "assistant", "content": "ok"},
                                                      "finish_reason": "stop"}],
                                         "usage": {"prompt_tokens": 1_000_000, "completion_tokens": 0, "total_tokens": 1_000_000}})

    provider = from_config("openai", cfg["providers"]["openai"])
    assert provider.client.api_key == "sk-test" and str(provider.client.base_url).startswith("https://api.openai.com/v1")
    provider.client = openai.AsyncOpenAI(base_url="https://api.openai.com/v1", api_key="sk-test",
                                         http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    plat = Platform.build(make_settings(tmp_path, force_model="luna"), {"openai": provider})
    await plat.init()
    await add_ticket(plat, "ENG-01")
    await plat.worker.wait_idle()
    body = _json.loads(seen[0].content)
    assert body["model"] == "gpt-6-luna" and body["reasoning_effort"] == "none"
    assert body["max_completion_tokens"] > 0 and "max_tokens" not in body
    async with plat.db.sessions() as s:
        run = (await s.execute(select(Run))).scalar_one()
    assert run.model_alias == "luna" and abs(run.cost_usd - 0.10) < 1e-6
    assert plat.router.route("luna", allow_external=True).provider.external is True
    with pytest.raises(Exception):
        plat.router.route("luna", allow_external=False)


async def test_websocket_requires_token_message_and_same_origin(tmp_path):
    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect

    from workforce.main import create_app

    plat = await make_platform(tmp_path, ScriptedProvider(), api_token="s3cret")
    app = create_app(plat.settings, plat)
    with TestClient(app) as client:
        with pytest.raises(WebSocketDisconnect) as bad_origin:
            with client.websocket_connect("/ws", headers={"origin": "https://evil.example"}) as ws:
                ws.receive_json()
        assert bad_origin.value.code == 4403
        with pytest.raises(WebSocketDisconnect) as bad_token:
            with client.websocket_connect("/ws", headers={"origin": "http://localhost:5173"}) as ws:
                ws.send_json({"token": "wrong"})
                ws.receive_json()
        assert bad_token.value.code == 4401
        with client.websocket_connect("/ws", headers={"origin": "http://localhost:5173"}) as ws:
            ws.send_json({"token": "s3cret"})
            assert ws.receive_json()["type"] == "ready"
            r = client.post("/api/tickets", json={"title": "Hello", "assignee": "human:operations"},
                            headers={"Authorization": "Bearer s3cret"})
            assert r.status_code == 200
            assert ws.receive_json()["type"] == "ticket.created"


async def test_intake_is_routed_by_front_desk_with_reason(tmp_path):
    """'Report an issue' with no assignee: the front desk picks the owner, and the owner works it."""
    from workforce.llm.scripted_provider import ScriptedProvider as SP, demo_script
    from workforce.main import create_app

    plat = Platform.build(make_settings(tmp_path, force_model="demo"), {"demo": SP(default=demo_script, name="demo")})
    await plat.init()
    app = create_app(plat.settings, plat)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        t = (await client.post("/api/intake", json={"text": "Code review needed: the pull request for the login page "
                                                    "has failing tests and a possible security bug", "author": "Jeb"})).json()
        assert t["status"] == "triage" and t["assignee"] == "EXE-00" and t["created_by"] == "human:Jeb"
        await plat.worker.tick()
        await plat.worker.wait_idle()
        routed = (await client.get(f"/api/tickets/{t['id']}")).json()
        assert routed["assignee"] == "ENG-01", routed
        assert any(c["kind"] == "routing" and "ENG-01" in c["text"] for c in routed["comments"])
        await plat.worker.tick()
        await plat.worker.wait_idle()
        done = (await client.get(f"/api/tickets/{t['id']}")).json()
        assert done["status"] in ("done", "review") and done["assignee"] == "ENG-01"
        team = (await client.get("/api/team")).json()
        assert {r["id"] for r in team} >= {"EXE-00", "ENG-01"} and any(r["dispatcher"] for r in team)


async def test_front_desk_question_reply_and_fallback(tmp_path):
    """Front desk asks the requester; the reply re-routes; a failed desk run falls back to keyword routing."""
    from workforce.main import create_app

    desk = ScriptedProvider([
        reply("Unclear.", [("ask_requester", {"ticket_id": 1, "question": "Which game is broken?"})]),
        reply("Asked."),
    ])
    plat = Platform.build(make_settings(tmp_path), {"anthropic": desk})
    await plat.init()
    app = create_app(plat.settings, plat)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        await client.post("/api/intake", json={"text": "it is broken again"})
        await plat.worker.tick()
        await plat.worker.wait_idle()
        t = (await client.get("/api/tickets/1")).json()
        assert t["status"] == "needs_info" and t["comments"][-1]["kind"] == "question"
        assert "Team right now" in desk.requests[0].transcript[0]["text"]
        await client.post("/api/tickets/1/comments", json={"text": "The slots game: bug in the bonus round, players lose coins"})
        assert (await client.get("/api/tickets/1")).json()["status"] == "triage"
        desk.queue = [reply("I will just stop.")]  # desk ends without routing -> keyword fallback
        await plat.worker.tick()
        await plat.worker.wait_idle()
        t = (await client.get("/api/tickets/1")).json()
        assert t["assignee"] == "GAM-02" and t["status"] in ("todo", "doing", "review", "done"), t
        assert any("keyword match" in c["text"] for c in t["comments"])


async def test_agent_returns_misrouted_ticket_and_others_see_team(tmp_path):
    provider = ScriptedProvider([
        reply("Not mine.", [("return_to_front_desk", {"ticket_id": 1, "reason": "This is finance work; FIN-02 should take it"})]),
        reply("Returned."),
    ])
    plat = await make_platform(tmp_path, provider)
    await add_ticket(plat, "ENG-01", "Categorise last month's AI spend")
    await plat.worker.tick()
    await plat.worker.wait_idle()
    from workforce.db import TicketComment

    async with plat.db.sessions() as s:
        t = await s.get(Ticket, 1)
        notes = [c.text for c in (await s.execute(select(TicketComment).order_by(TicketComment.id))).scalars()]
    # ENG-01 hands it back; the desk (no routing reply here) falls back to keyword match -> finance.
    assert notes[0].startswith("Returned by") and "(ENG-01)" in notes[0] and "FIN-02" in notes[1] and t.assignee == "FIN-02"
    assert "return_to_front_desk" in {x.name for x in provider.requests[0].tools}
    assert "EXE-00" in provider.requests[0].system and "[front desk]" in provider.requests[0].system


def test_context_trims_old_tool_results_in_steps_that_keep_the_cache():
    from workforce.runtime.context import compact

    def run(n: int, size: int = 9000) -> list[dict]:
        t: list[dict] = [{"role": "user", "text": "task"}]
        for i in range(n):
            t.append({"role": "assistant", "text": "", "tool_calls": [{"id": f"c{i}", "name": "fetch", "input": {}}]})
            t.append({"role": "tool_results", "results": [{"tool_call_id": f"c{i}", "content": f"{i}" * size, "is_error": False}]})
        return t

    assert compact(run(2)) == run(2)  # under the budget: sent as it is
    sent = [compact(run(n)) for n in range(1, 9)]
    for n, s in enumerate(sent, start=1):
        assert s[-1] == run(n)[-1]  # the newest result is always whole
        assert run(n) != s or n < 3
    # Once trimmed, an entry looks the same in every later request, so the cached start stays valid.
    for a, b in zip(sent, sent[1:]):
        trimmed_a = [e for e in a if e["role"] == "tool_results" and "Trimmed to save tokens" in e["results"][0]["content"]]
        for e in trimmed_a:
            assert e in b
    # The start of the request changes only when the budget overflows, not on every step.
    changes = sum(1 for a, b in zip(sent, sent[1:]) if b[: len(a)] != a)
    assert 1 <= changes <= 3
    biggest = sent[-1]
    assert sum(len(r["content"]) for e in biggest if e["role"] == "tool_results" for r in e["results"]) < 8 * 9000 / 2


async def test_openai_provider_sends_the_agent_cache_key_only_when_enabled():
    import httpx

    from workforce.llm.openai_compat_provider import OpenAICompatibleProvider
    from workforce.llm.types import CompletionRequest

    seen: list[dict] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(json.loads(req.content))
        return httpx.Response(200, json={"id": "x", "object": "chat.completion", "created": 0, "model": "m",
                                         "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "ok"}}],
                                         "usage": {"prompt_tokens": 10, "completion_tokens": 1, "total_tokens": 11,
                                                   "prompt_tokens_details": {"cached_tokens": 6}}})

    for flag in (True, False):
        p = OpenAICompatibleProvider("t", "http://model.test/v1", "k", http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
                                     prompt_cache_key=flag)
        r = await p.complete("m", CompletionRequest(system="s", transcript=[{"role": "user", "text": "hi"}], cache_key="yesfig-agent-AG-001"))
        assert r.usage.cache_read_tokens == 6 and r.usage.input_tokens == 4
    assert seen[0]["prompt_cache_key"] == "yesfig-agent-AG-001" and "prompt_cache_key" not in seen[1]
