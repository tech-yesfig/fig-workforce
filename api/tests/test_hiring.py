"""The hiring model: staff from the database, plugins, the org board, triggers, training, the dashboard and MCP."""

from __future__ import annotations

import io
import json
import re
import zipfile
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from workforce import plugins, relations, reporter
from workforce.config import Settings
from workforce.connections import net, secrets
from workforce.connections.connectors import Ctx, SignalIn
from workforce.connections.service import save_connection
from workforce.db import Agent, AgentInstruction, Connection, Relationship, Run, Ticket
from workforce.llm.scripted_provider import ScriptedProvider, demo_script
from workforce.main import create_app
from workforce.platform import Platform
from workforce.runtime.tools import TOOLS, ToolContext, ToolInputError

ROOT = Path(__file__).resolve().parents[2]
KEY = secrets.new_key()


@pytest.fixture(autouse=True)
def _hiring_model(monkeypatch, tmp_path):
    empty = tmp_path / "no-agents"
    empty.mkdir()
    monkeypatch.setenv("WORKFORCE_AGENTS_DIR", str(empty))
    monkeypatch.setenv("WORKFORCE_OFFICE_FILE", str(ROOT / "config" / "office.yaml"))
    monkeypatch.setenv("WORKFORCE_PLAYBOOKS_FILE", str(ROOT / "config" / "playbooks.yaml"))

    async def public(host: str, allow_private: bool = False) -> None:
        return None
    monkeypatch.setattr(net, "assert_public", public)
    yield
    net.transport = None


async def office(tmp_path: Path) -> Platform:
    settings = Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/t.db", worker_enabled=False, auth_required=False,
                        secret_key=KEY, playtest_dir=tmp_path / "pt", training_dir=tmp_path / "training")
    plat = Platform.build(settings, {"anthropic": ScriptedProvider(default=demo_script)})
    await plat.init()
    await plat.staff.wait_idle()  # the starter hires' job descriptions
    return plat


def client(plat: Platform) -> httpx.AsyncClient:
    async def settle(r: httpx.Response) -> None:
        # Staff changes reload the roster in the background; let it finish before the test looks.
        if r.request.method != "GET":
            await plat.staff.wait_idle()

    return httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app(plat.settings, plat)), base_url="http://t",
                             event_hooks={"response": [settle]})


def by_name(plat: Platform, name: str) -> str:
    return next(a.id for a in plat.registry.agents.values() if a.name == name)


def ctx_for(plat: Platform, s, agent_id: str) -> ToolContext:
    return ToolContext(session=s, agent=plat.registry.get(agent_id), run=Run(agent_id=agent_id), registry=plat.registry,
                       bus=plat.bus, settings=plat.settings, brain=plat.brain)


async def test_first_start_makes_permanent_staff_and_two_starter_hires(tmp_path):
    plat = await office(tmp_path)
    assert not plat.registry.legacy
    names = {a.name: a for a in plat.registry.agents.values()}
    assert {"Officer", "Reporter", "Pip", "Sage"} <= set(names)
    assert names["Officer"].permanent and names["Reporter"].role == "reporter"
    pip, sage = names["Pip"], names["Sage"]
    assert pip.status == "employed" and pip.job_description and pip.instructions_version == 1
    assert "playtest_game" in pip.tools and "seo_crawl_site" not in pip.tools
    assert "seo_crawl_site" in sage.tools and "fetch_webpage" in sage.tools and "playtest_game" not in sage.tools
    assert any(t.cron == "0 8 * * 1" for t in sage.triggers)
    assert "assign_ticket" in names["Officer"].tools and "playtest_game" not in names["Officer"].tools
    async with plat.db.sessions() as s:
        conns = (await s.execute(select(Connection))).scalars().all()
    assert {c.name for c in conns} >= {"Web reader", "FigMayhem trial", "yesfig.com"}
    assert all("*" not in (c.agents or []) for c in conns)
    await plat.init()  # a restart changes nothing
    assert len([a for a in plat.registry.agents.values() if a.name == "Pip"]) == 1


async def test_hire_leave_return_and_terminate(tmp_path):
    plat = await office(tmp_path)
    async with client(plat) as c:
        r = await c.post("/api/staff/hire", json={"name": "Nova", "position": "Support triage analyst",
                                                  "context": "Reads customer emails and sorts them. Flags refunds for a person."})
        assert r.status_code == 200 and r.json()["status"] == "hiring"
        nova = r.json()["id"]
        assert (await c.post("/api/staff/hire", json={"name": "nova", "position": "x" * 3})).status_code == 400
        await plat.staff.wait_idle()
        a = (await c.get(f"/api/staff/{nova}")).json()
        assert a["status"] == "employed" and a["jd_short"] and "## Responsibilities" in a["jd_long"]
        assert nova in plat.registry.agents and plat.registry.agents[nova].enabled

        site = next(p["id"] for p in a["plugin_choices"] if p["name"] == "yesfig.com")
        assert (await c.put(f"/api/staff/{nova}/plugins", json={"plugins": [site]})).status_code == 200
        assert "seo_audit_page" in plat.registry.agents[nova].tools

        assert (await c.post(f"/api/staff/{nova}/status", json={"status": "on_leave"})).json()["status"] == "on_leave"
        assert not plat.registry.agents[nova].enabled
        async with plat.db.sessions() as s:  # the Officer cannot give work to someone on leave
            t = Ticket(title="x", assignee="OFFICER", status="triage", created_by="human:test")
            s.add(t)
            await s.flush()
            with pytest.raises(ToolInputError, match="on leave"):
                await TOOLS["assign_ticket"].handler(ctx_for(plat, s, "OFFICER"), {"ticket_id": t.id, "assignee": nova, "reason": "x"})
        assert (await c.post(f"/api/agents/{nova}/resume")).json()["status"] == "employed"

        async with plat.db.sessions() as s:
            s.add(Ticket(title="open work", assignee=nova, status="todo", created_by="human:test"))
            await s.commit()
        assert (await c.post(f"/api/staff/{nova}/status", json={"status": "terminated"})).status_code == 400  # needs the name
        r = await c.post(f"/api/staff/{nova}/status", json={"status": "terminated", "confirm_name": "Nova"})
        assert r.json()["status"] == "terminated" and nova not in plat.registry.agents
        assert (await c.post("/api/staff/OFFICER/status", json={"status": "on_leave"})).status_code == 400
    async with plat.db.sessions() as s:
        t = (await s.execute(select(Ticket).where(Ticket.title == "open work"))).scalar_one()
        assert t.assignee == "OFFICER" and t.status == "triage"
        assert not [c for c in (await s.execute(select(Connection))).scalars() if nova in (c.agents or [])]


async def test_org_board_passes_output_and_approval_gates_it(tmp_path):
    plat = await office(tmp_path)
    pip, sage = by_name(plat, "Pip"), by_name(plat, "Sage")
    async with client(plat) as c:
        assert (await c.post("/api/relationships", json={"from_agent": pip, "to_agent": pip, "verb": "reports to"})).status_code == 400
        # The Officer and Reporter can be connected for special arrangements.
        officer_line = await c.post("/api/relationships", json={"from_agent": pip, "to_agent": "OFFICER", "verb": "reports to"})
        assert officer_line.status_code == 200
        assert (await c.delete(f"/api/relationships/{officer_line.json()['id']}")).status_code == 200
        r = await c.post("/api/relationships", json={"from_agent": pip, "to_agent": sage, "verb": "Reports To", "behavior": "copy"})
        assert r.status_code == 200 and r.json()["verb"] == "reports to"
    assert any("reports to" in x for x in plat.registry.agents[pip].org_lines)
    async with plat.db.sessions() as s:
        t = Ticket(title="Playtest FigIt", assignee=pip, status="done", result="Two bugs found.", created_by="human:test")
        s.add(t)
        await s.flush()
        made = await relations.after_output(s, plat.registry, plat.bus, t)
        assert len(made) == 1 and made[0].assignee == sage and "Two bugs found." in made[0].description
        await s.commit()

    async with plat.db.sessions() as s:  # now Sage must approve Pip's work first
        s.add(Relationship(from_agent=pip, to_agent=sage, verb="validates", behavior="approve"))
        await s.commit()
    await plat.staff.reload()
    async with plat.db.sessions() as s:
        t = Ticket(title="Playtest FigTower", assignee=pip, status="done", result="v1", created_by="human:test")
        s.add(t)
        await s.flush()
        made = await relations.after_output(s, plat.registry, plat.bus, t)
        assert t.status == "review" and len(made) == 1 and made[0].relation["validation"]
        validate = TOOLS["validate_work"].handler
        for n in range(3):
            vt = made[0]
            out = await validate(ctx_for(plat, s, sage), {"ticket_id": vt.id, "verdict": "reject", "notes": "Add steps to reproduce"})
            assert "Rejected" in out
            if n < 2:
                assert t.status == "todo"
                t.status, t.result = "done", f"v{n + 2}"
                made = await relations.after_output(s, plat.registry, plat.bus, t)
        assert t.status == "blocked"  # three rejections: a person decides

        t2 = Ticket(title="Playtest FigIt again", assignee=pip, status="done", result="ok", created_by="human:test")
        s.add(t2)
        await s.flush()
        made = await relations.after_output(s, plat.registry, plat.bus, t2)
        out = await validate(ctx_for(plat, s, sage), {"ticket_id": made[0].id, "verdict": "approve"})
        assert t2.status == "done" and "went on" in out  # approved, then the copy line fires
        copies = (await s.execute(select(Ticket).where(Ticket.parent_id == t2.id, Ticket.assignee == sage))).scalars().all()
        assert any((x.relation or {}).get("behavior") == "copy" for x in copies)


async def test_agent_trigger_beats_the_officer_and_respects_plugin_access(tmp_path):
    plat = await office(tmp_path)
    sage = by_name(plat, "Sage")
    async with plat.db.sessions() as s:
        site = (await s.execute(select(Connection).where(Connection.name == "yesfig.com"))).scalar_one()
        sig = await plat.brain.ingest(s, site, SignalIn("site.slow", "yesfig.com is slow", "4.2 s", "warning", {"url": site.config["url"]},
                                                        dedupe_key="slow-1"))
        await s.commit()
        t = (await s.execute(select(Ticket).where(Ticket.signal_id == sig.id))).scalar_one()
        assert t.assignee == sage and t.status == "todo"

        hook = await save_connection(s, plat.settings, "human:test", conn=None, type_id="webhook", name="Forms",
                                     config={"topic": "contact"}, secret="x" * 20, enabled=True, interval_seconds=None, agents=[],
                                     trusted=False, sensitive=False, known_agents=set(plat.registry.agents), default_all=False)
        await s.commit()
        assert hook.agents == []
        s.add(AgentInstruction(agent_id=sage, version=2, summary="", instructions_md="x", created_by="t",
                               triggers=[{"description": "Email from yesfig.com", "kind": ["email.received"], "where": {"from": "@yesfig\\.com$"}}]))
        (await s.get(Agent, sage)).instructions_version = 2
        await s.commit()
    await plat.staff.reload()
    async with plat.db.sessions() as s:
        hook = await s.get(Connection, hook.id)
        mail = SignalIn("email.received", "Email", "hi", "notice", {"from": "ann@yesfig.com", "subject": "hi"}, dedupe_key="m1")
        sig = await plat.brain.ingest(s, hook, mail)
        await s.commit()
        t = (await s.execute(select(Ticket).where(Ticket.signal_id == sig.id))).scalar()
        assert t is None or t.assignee != sage  # Sage has no access to this plugin: the trigger does not fire
        hook.agents = [sage]
        await s.commit()
    await plat.staff.reload()
    async with plat.db.sessions() as s:
        hook = await s.get(Connection, hook.id)
        sig = await plat.brain.ingest(s, hook, SignalIn("email.received", "Email", "hi", "notice",
                                                         {"from": "ann@yesfig.com", "subject": "hi again"}, dedupe_key="m2"))
        await s.commit()
        t = (await s.execute(select(Ticket).where(Ticket.signal_id == sig.id))).scalar_one()
        assert t.assignee == sage
        sig = await plat.brain.ingest(s, hook, SignalIn("email.received", "Email", "hi", "notice",
                                                         {"from": "bob@other.test", "subject": "hi"}, dedupe_key="m3"))
        await s.commit()
        t = (await s.execute(select(Ticket).where(Ticket.signal_id == sig.id))).scalar()
        assert t is None or t.assignee != sage


def docx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", f"<w:document><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>")
    return buf.getvalue()


async def test_training_proposes_then_confirms_new_instructions(tmp_path):
    plat = await office(tmp_path)
    pip = by_name(plat, "Pip")
    async with client(plat) as c:
        sid = (await c.post(f"/api/staff/{pip}/training")).json()["id"]
        assert (await c.post(f"/api/staff/{pip}/training")).json()["id"] == sid  # one open training at a time
        r = await c.post(f"/api/training/{sid}/chat", json={"text": "Always test the pause menu first."})
        assert [m["kind"] for m in r.json()["messages"]] == ["chat_admin", "chat_agent"]
        await c.post(f"/api/training/{sid}/text", json={"text": "Start only when you receive emails from the yesfig.com domain."})
        r = await c.post(f"/api/training/{sid}/files", content=docx("Report bugs in a table with severity S1 to S4."),
                         headers={"X-Filename": "../../rules.docx"})
        f = r.json()
        assert f["status"] == "ok" and "severity S1 to S4" in f["text"] and f["filename"] == "rules.docx"
        assert list((tmp_path / "training" / pip / str(sid)).iterdir())
        r = await c.post(f"/api/training/{sid}/files", content=b"%PDF-1.4 x", headers={"X-Filename": "a.pdf"})
        assert r.json()["status"] == "error"  # a broken PDF is kept and reported, not fatal
        r = await c.post(f"/api/training/{sid}/files", content=_pdf("Smoke test every Monday at 9"), headers={"X-Filename": "plan.pdf"})
        assert r.json()["status"] == "ok" and "Smoke test every Monday" in r.json()["text"]
        r = await c.post(f"/api/training/{sid}/voice", content=b"RIFF....", headers={"X-Filename": "note.webm"})
        assert r.json()["kind"] == "voice"  # demo mode: kept, not transcribed

        assert (await c.post(f"/api/training/{sid}/synthesize")).json()["status"] == "synthesizing"
        await plat.staff.wait_idle()
        t = (await c.get(f"/api/training/{sid}")).json()
        assert t["status"] == "proposed", t["error"]
        p = t["proposal"]
        assert p["summary"] and "pause menu" in p["instructions"] and "S1 to S4" in p["instructions"]
        email = [x for x in p["triggers"] if x.get("kind") == ["email.received"]]
        assert email and email[0]["where"]["from"] == "@yesfig\\.com$"
        assert any(x.get("kind") == ["game.smoke.due"] for x in p["triggers"])  # kept the old ones

        r = await c.post(f"/api/training/{sid}/confirm", json={})
        assert r.json()["version"] == 2
    spec = plat.registry.agents[pip]
    assert spec.instructions_version == 2 and "pause menu" in spec.instructions
    assert any(t.description.startswith("Email from a yesfig.com") for t in spec.event_triggers)
    async with client(plat) as c:
        assert (await c.post(f"/api/training/{sid}/text", json={"text": "late"})).status_code == 409
        assert (await c.post(f"/api/staff/{pip}/instructions/1/restore")).json()["version"] == 3
    assert "pause menu" not in plat.registry.agents[pip].instructions


def test_bad_triggers_are_dropped_with_a_reason():
    from workforce.training import clean_triggers
    keep, notes = clean_triggers([
        {"description": "ok", "kind": ["email.received"], "where": {"from": "@a\\.com$"}},
        {"description": "bad regex", "kind": ["x"], "where": {"from": "("}},
        {"description": "bad cron", "cron": "every day"},
        {"description": "everything", "kind": ["*"]},
        {"kind": ["x"]},
        {"description": "weekly", "cron": "0 8 * * 1"},
    ])
    assert [k["description"] for k in keep] == ["ok", "weekly"] and len(notes) == 4


async def test_dashboard_and_briefing(tmp_path):
    plat = await office(tmp_path)
    pip = by_name(plat, "Pip")
    async with plat.db.sessions() as s:
        s.add(Ticket(title="Stuck", assignee=pip, status="blocked", result="no game", created_by="human:test"))
        s.add(Ticket(title="Finished", assignee=pip, status="done", result="All good.", created_by="human:test"))
        await s.commit()
    async with client(plat) as c:
        d = (await c.get("/api/dashboard")).json()
        assert d["kpis"]["blocked"] == 1 and d["kpis"]["done_today"] >= 1
        assert any(a["kind"] == "blocked" for a in d["attention"]) and d["outputs"][0]["title"] == "Finished"
        assert len(d["flow"]) == 14 and {a["name"] for a in d["agents"]} >= {"Pip", "Sage", "Officer"}
    slot, _ = reporter.briefing_slots(plat.settings)
    run_id = await reporter.maybe_brief(plat.db, plat.registry, plat.bus, plat.settings, now=slot)
    assert run_id and await reporter.maybe_brief(plat.db, plat.registry, plat.bus, plat.settings, now=slot) is None  # one at a time
    await plat.runner.execute(run_id)
    async with client(plat) as c:
        brief = (await c.get("/api/dashboard")).json()["briefing"]
    body = brief["body_md"]
    assert brief and "```summary" in body and "```kpis" in body and "```chart" in body and "## Decisions" in body
    assert "Demo mode" in body


async def test_mcp_plugin_lists_tools_and_calls_them(tmp_path):
    calls: list[dict] = []

    def handler(req: httpx.Request) -> httpx.Response:
        if req.method == "DELETE":
            return httpx.Response(200)
        assert req.headers["authorization"] == "Bearer tok-123"
        body = json.loads(req.content)
        calls.append(body)
        if body["method"] == "initialize":
            return httpx.Response(200, headers={"mcp-session-id": "s1"}, json={"jsonrpc": "2.0", "id": body["id"], "result": {
                "protocolVersion": "2025-06-18", "capabilities": {"tools": {}}, "serverInfo": {"name": "t", "version": "1"}}})
        if "id" not in body:
            return httpx.Response(202)
        if body["method"] == "tools/list":
            tools = [{"name": "search_docs", "description": "Search", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}}},
                      "annotations": {"readOnlyHint": True}},
                     {"name": "delete_doc", "description": "Delete", "inputSchema": {"type": "object"}}]
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": {"tools": tools}})
        sse = f'event: message\ndata: {json.dumps({"jsonrpc": "2.0", "id": body["id"], "result": {"content": [{"type": "text", "text": "found 3"}]}})}\n\n'
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, text=sse)

    net.transport = httpx.MockTransport(handler)
    plat = await office(tmp_path)
    sage = by_name(plat, "Sage")
    async with plat.db.sessions() as s:
        conn = await save_connection(s, plat.settings, "human:test", conn=None, type_id="mcp", name="Docs MCP",
                                     config={"url": "https://mcp.example.test/mcp"}, secret="tok-123", enabled=True,
                                     interval_seconds=None, agents=[sage], trusted=False, sensitive=False,
                                     known_agents=set(plat.registry.agents), default_all=False)
        await s.commit()
        res = await plugins.poll_mcp(plat.connections.ctx(conn))
        conn.snapshot = res.snapshot
        await s.commit()
        cid = conn.id
    assert [t["name"] for t in res.snapshot["tools"]] == ["search_docs", "delete_doc"]
    await plat.staff.reload()
    read, write = plugins.mcp_tool_name(cid, "search_docs"), plugins.mcp_tool_name(cid, "delete_doc")
    assert read in plat.registry.agents[sage].tools and write in plat.registry.agents[sage].tools
    assert plugins.lookup(read).tier == "T0" and plugins.lookup(write).tier == "T2"  # changes wait for a person
    async with plat.db.sessions() as s:
        out = await plugins.lookup(read).handler(ctx_for(plat, s, sage), {"q": "pricing"})
    assert "found 3" in out and "untrusted_content" in out and "tok-123" not in out
    assert calls[-1]["method"] == "tools/call" and calls[-1]["params"] == {"name": "search_docs", "arguments": {"q": "pricing"}}


def _pdf(text: str) -> bytes:
    """A one-page PDF with a line of text, built by hand so the test needs no PDF writer."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)


async def test_briefing_runs_at_8_12_and_17_los_angeles_time(tmp_path):
    from datetime import datetime, timedelta, timezone
    from zoneinfo import ZoneInfo

    plat = await office(tmp_path)
    la = ZoneInfo("America/Los_Angeles")
    assert plat.settings.briefing_times == ["08:00", "12:00", "17:00"] and plat.settings.briefing_timezone == "America/Los_Angeles"

    def at(y: int, mo: int, d: int, h: int, mi: int) -> datetime:
        return datetime(y, mo, d, h, mi, tzinfo=la).astimezone(timezone.utc)

    # The slots follow Los Angeles clocks on both sides of daylight saving (UTC-7 in July, UTC-8 in January).
    assert reporter.briefing_slots(plat.settings, at(2026, 7, 1, 9, 0)) == (at(2026, 7, 1, 8, 0), at(2026, 7, 1, 12, 0))
    assert at(2026, 7, 1, 8, 0).hour == 15 and at(2026, 1, 15, 8, 0).hour == 16
    assert reporter.briefing_slots(plat.settings, at(2026, 1, 15, 18, 0)) == (at(2026, 1, 15, 17, 0), at(2026, 1, 16, 8, 0))

    brief = lambda now: reporter.maybe_brief(plat.db, plat.registry, plat.bus, plat.settings, now=now)  # noqa: E731

    async def finish_briefings(created: datetime) -> None:
        async with plat.db.sessions() as s:
            for r in (await s.execute(select(Run).where(Run.kind == "briefing"))).scalars():
                if r.status == "queued":
                    r.status, r.created_at = "succeeded", created
            await s.commit()

    t8 = at(2026, 7, 1, 8, 0)
    assert await brief(t8 + timedelta(minutes=1))  # 08:01: the 8 AM briefing starts
    assert await brief(t8 + timedelta(minutes=2)) is None  # one at a time
    await finish_briefings(t8 + timedelta(minutes=1))
    assert await brief(t8 + timedelta(hours=2)) is None  # 10:00: 8 AM already done, noon not yet
    assert await brief(at(2026, 7, 1, 12, 0)) is not None  # noon
    await finish_briefings(at(2026, 7, 1, 12, 0))
    assert await brief(at(2026, 7, 1, 16, 59)) is None
    # The server was down at 5 PM and came back at 8 PM: that briefing is skipped, the next morning's runs.
    assert await brief(at(2026, 7, 1, 20, 0)) is None
    assert await brief(at(2026, 7, 2, 8, 5)) is not None


def test_report_fields_become_visual_blocks():
    from workforce.reportfmt import report_body

    body = report_body({"title": "SEO", "summary": "Two fixes matter this week.", "status": "watch",
                        "kpis": [{"label": "Mobile score", "value": "not measured", "target": ">= 70", "status": "unknown"}],
                        "decisions": [{"title": "Add a PageSpeed key?", "priority": "high", "recommended": "Yes"}],
                        "findings": [{"title": "Duplicate titles", "priority": "medium", "evidence": "x" * 2000}],
                        "charts": [{"type": "pie", "labels": ["a", "b"], "series": [{"name": "n", "values": [1, "bad"]}]}],
                        "details_markdown": "# Raw\n```\ncode\n```"})
    blocks = re.findall(r"```(\w+)\n(.*?)\n```", body, re.S)
    kinds = [k for k, _ in blocks]
    assert kinds[:5] == ["summary", "kpis", "decisions", "chart", "findings"]
    data = {k: json.loads(v) for k, v in blocks if k != "summary"} | {"summary": json.loads(blocks[0][1])}
    assert data["summary"] == {"text": "Two fixes matter this week.", "status": "watch"}
    assert data["chart"]["type"] == "bar" and data["chart"]["series"][0]["values"] == [1, 0]  # unknown type and value cleaned
    assert len(data["findings"][0]["evidence"]) == 600
    assert "## Details" in body and "### Raw" in body  # details stay one level below
    old = report_body({"title": "x", "body_markdown": "# Old style\nText"})  # older callers still work
    assert '"text": "Old style"' in old and "## Details" in old


def test_report_tables_and_briefing_links():
    from workforce.reportfmt import briefing_body, report_body

    body = report_body({"title": "t", "summary": "s", "decisions": [{"title": "Approve it?", "priority": "high", "approval_id": 7}],
                        "tables": [{"title": "Pages", "columns": ["Page", "Score"],
                                    "rows": [["/home", {"text": "42", "status": "bad"}], {"cells": ["/a", 90], "ticket_id": 3}, "junk"]},
                                   {"columns": [], "rows": [["x"]]}]})
    blocks = dict(re.findall(r"```(\w+)\n(.*?)\n```", body, re.S))
    assert json.loads(blocks["decisions"])[0]["approval_id"] == 7
    table = json.loads(blocks["table"])
    assert table["rows"] == [{"cells": ["/home", {"text": "42", "status": "bad"}]}, {"cells": ["/a", 90], "ticket_id": 3}]
    # The briefing's tables come from the dashboard, with links to act on, and are marked live for the dashboard page.
    data = {"kpis": {}, "flow": [], "agents": [],
            "attention": [{"kind": "approval", "approval_id": 5, "title": "Send reply", "who": "Pip"}],
            "outputs": [{"ticket_id": 9, "title": "Audit", "status": "review", "who": "Sage"}]}
    brief = briefing_body(data, '{"headline": "Fine", "status": "on_track"}')
    tables = [json.loads(b) for k, b in re.findall(r"```(\w+)\n(.*?)\n```", brief, re.S) if k == "table"]
    assert [t["title"] for t in tables] == ["Waiting on a person", "Finished lately"] and all(t["live"] for t in tables)
    assert tables[0]["rows"][0]["approval_id"] == 5 and tables[1]["rows"][0]["ticket_id"] == 9
