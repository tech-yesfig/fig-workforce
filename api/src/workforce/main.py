"""HTTP + WebSocket API for the office dashboard. Run: `uv run workforce serve`."""

from __future__ import annotations

import asyncio
import contextlib
import hmac
from collections.abc import AsyncGenerator
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from . import auth as authn
from . import office_api, staff_api
from .auth import COOKIE, Identity
from .config import Settings, get_settings
from .db import Agent, AgentState, Approval, AuditLog, ChatMessage, Memory, Report, Run, Ticket, TicketComment, TrainingSession, UsageEntry, audit
from .knowledge import index_directory
from .platform import Platform
from .runtime import browser as browsers
from .runtime import gamelab
from .runtime.loop import approval_dict
from .runtime.team import team_rows
from .runtime.tools import ticket_dict, tools_for
from .runtime.worker import start_chat_run


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    author: str = "human:dashboard"


class TicketIn(BaseModel):
    title: str = Field(min_length=3, max_length=300)
    description: str = ""
    assignee: str | None = None  # empty: the front desk routes it
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    author: str = Field(default="", max_length=48)


class IntakeIn(BaseModel):
    """'Report an issue': free text from any app. The office decides who handles it."""
    text: str = Field(min_length=3, max_length=20000)
    title: str = Field(default="", max_length=300)
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    author: str = Field(default="", max_length=48)


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    author: str = Field(default="", max_length=48)
    reopen: bool = True  # on a blocked/review ticket, send it back to the agent with this note


class TicketPatch(BaseModel):
    status: Literal["triage", "todo", "doing", "review", "blocked", "done", "cancelled"] | None = None
    result: str | None = None
    assignee: str | None = None


class Decision(BaseModel):
    approve: bool
    note: str = ""
    decided_by: str = Field(default="human:dashboard", max_length=64)


def comment_dict(c: TicketComment) -> dict[str, Any]:
    return {"id": c.id, "ticket_id": c.ticket_id, "author": c.author, "kind": c.kind, "text": c.text,
            "created_at": c.created_at.isoformat() if c.created_at else None}


def create_app(settings: Settings | None = None, platform: Platform | None = None) -> FastAPI:
    settings = settings or get_settings()
    plat = platform or Platform.build(settings)

    @contextlib.asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncGenerator[None]:
        await plat.init()
        await app.state.tidy()
        task = asyncio.create_task(plat.worker.run_forever()) if settings.worker_enabled else None
        yield
        if task:
            await plat.worker.stop()
            task.cancel()
        await browsers.pool.close_all()  # stop every agent's Lightpanda process
        await gamelab.lab.close_all()  # and every game-lab Chrome
        await plat.db.dispose()

    app = FastAPI(title="YesFig Workforce", version="0.1.0", lifespan=lifespan)
    app.state.platform = plat
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"],
                       allow_credentials=True)

    @app.middleware("http")
    async def no_store(request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
        return response

    def machine(authorization: str) -> bool:
        token = authorization.removeprefix("Bearer ").strip()
        return bool(settings.api_token and token) and hmac.compare_digest(token.encode(), settings.api_token.encode())

    async def identify(cookie: str | None, authorization: str) -> Identity | None:
        """Who is calling: a signed-in person (cookie), a machine client (bearer token), or nobody."""
        if machine(authorization):
            return Identity.make("api-token", "token")
        if cookie:
            async with plat.db.sessions() as s:
                who = await authn.session_identity(s, cookie, settings)
            if who is not None:
                return who
        if not settings.auth_required and not settings.api_token:
            return Identity.make("local-dev", "open")  # development only: WORKFORCE_AUTH_REQUIRED=false
        return None

    async def auth(request: Request, authorization: str = Header(default="")) -> Identity:
        who = await identify(request.cookies.get(COOKIE), authorization)
        if who is None:
            raise HTTPException(401, "Sign in to use the office")
        if who.kind == "user":
            # A cookie rides along on requests other sites trigger, so changes must come from the office's own pages.
            if request.method not in ("GET", "HEAD", "OPTIONS") and not authn.origin_allowed(
                    request.headers.get("origin"), request.headers.get("host"), settings):
                raise HTTPException(403, "This request did not come from the office")
            if who.must_change_password and not request.url.path.startswith("/api/auth/"):
                raise HTTPException(403, "password_change_required")
        return who

    # ------------------------------------------------------------------ agents & office

    async def agent_view(s, agent_id: str, pre: tuple[dict, dict] | None = None) -> dict[str, Any]:
        """One agent for the office. `pre` (states, spend) comes from agent_facts when listing many at once."""
        spec = plat.registry.get(agent_id)
        states, spends = pre if pre is not None else await agent_facts(s, [agent_id])
        state = states.get(agent_id)
        spent = spends.get(agent_id, 0.0)
        alias = settings.force_model or spec.model.primary or plat.router.default_alias
        route = plat.router.config.get("models", {}).get(alias, {})
        provider = plat.router.config.get("providers", {}).get(route.get("provider", ""), {})
        return {
            "id": spec.id, "name": spec.name, "title": spec.title, "department": spec.department,
            "human_owner": spec.human_owner, "stage": spec.stage, "mission": spec.mission,
            "model_alias": alias, "model": route.get("model", "?"),
            "provider": route.get("provider", "?"), "external_model": bool(provider.get("external", False)), "autonomy_ceiling": spec.autonomy_ceiling,
            "delegates_to": spec.delegates_to, "tools": [t.name for t in tools_for(spec)],
            "data_policy": spec.data_policy.model_dump(), "limits": spec.limits.model_dump(),
            "appearance": spec.appearance.model_dump(), "responsibilities": spec.responsibilities,
            "needs": [n.model_dump() for n in spec.needs],
            "enabled": bool(state.enabled) if state else spec.enabled,
            "activity": state.activity if state else "idle", "activity_detail": state.activity_detail if state else "",
            "current_ticket_id": state.current_ticket_id if state else None,
            "spent_24h_usd": round(float(spent or 0), 6),
            "position": spec.title, "role": spec.role, "status": spec.status, "permanent": spec.permanent,
            "plugins": spec.plugins, "instructions_version": spec.instructions_version,
            "hired": bool(spec.job_description) and not plat.registry.legacy,
        }

    async def agent_facts(s, ids: list[str]) -> tuple[dict, dict]:
        """State and last-24h spend for many agents in two queries (the database may be far away)."""
        start = datetime.now(timezone.utc) - timedelta(days=1)
        states = {st.agent_id: st for st in (await s.execute(select(AgentState).where(AgentState.agent_id.in_(ids)))).scalars()}
        spends = dict((await s.execute(select(UsageEntry.agent_id, func.coalesce(func.sum(UsageEntry.cost_usd), 0.0))
                                       .where(UsageEntry.agent_id.in_(ids), UsageEntry.ts >= start)
                                       .group_by(UsageEntry.agent_id))).all())
        return states, spends

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        return {"ok": True, "agents": len(plat.registry.agents), "default_model": plat.router.default_alias,
                "force_model": settings.force_model, "kill_switch": settings.kill_switch,
                "sign_in": settings.auth_required or bool(settings.api_token)}

    @app.get("/api/office")
    async def office(_: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            ids = list(plat.registry.agents)
            pre = await agent_facts(s, ids)
            agents = [await agent_view(s, a, pre) for a in ids]
            alerts: dict[str, list[str]] = {"hiring_errors": [], "training_to_confirm": []}
            if not plat.registry.legacy:  # what the Staff tab's red dot counts
                alerts["hiring_errors"] = list((await s.execute(select(Agent.id).where(Agent.status == "hiring", Agent.jd_error != ""))).scalars())
                alerts["training_to_confirm"] = list((await s.execute(select(TrainingSession.agent_id).where(TrainingSession.status == "proposed"))).scalars())
        return {"company_name": plat.registry.office.company_name, "dispatcher": plat.registry.office.dispatcher,
                "departments": [d.model_dump() for d in plat.registry.office.departments], "agents": agents, "alerts": alerts}

    @app.get("/api/agents/{agent_id}")
    async def get_agent(agent_id: str, _: Identity = Depends(auth)) -> dict[str, Any]:
        _known(agent_id)
        async with plat.db.sessions() as s:
            return await agent_view(s, agent_id)

    @app.post("/api/agents/{agent_id}/pause")
    async def pause_agent(agent_id: str, who: Identity = Depends(auth)) -> dict[str, Any]:
        return await toggle_agent(agent_id, "pause", who)

    @app.post("/api/agents/{agent_id}/resume")
    async def resume_agent(agent_id: str, who: Identity = Depends(auth)) -> dict[str, Any]:
        return await toggle_agent(agent_id, "resume", who)

    async def toggle_agent(agent_id: str, action: Literal["pause", "resume"], who: str) -> dict[str, Any]:
        _known(agent_id)
        if not plat.registry.legacy:  # hired staff: pausing is going on leave
            async with plat.db.sessions() as s:
                try:
                    await plat.staff.set_status(s, who, agent_id, "on_leave" if action == "pause" else "employed")
                except ValueError as e:
                    raise HTTPException(400, str(e)) from e
                await s.commit()
            spec = plat.registry.agents.get(agent_id)
            if spec is not None:  # answer with the new state now; the full rebuild follows in the background
                spec.status = "on_leave" if action == "pause" else "employed"
                spec.enabled = action == "resume"
            plat.staff.reload_soon()
            async with plat.db.sessions() as s:
                return await agent_view(s, agent_id)
        async with plat.db.sessions() as s:
            state = await s.get(AgentState, agent_id) or AgentState(agent_id=agent_id)
            state.enabled = action == "resume"
            if action == "pause":
                state.activity = "idle"
            s.add(state)
            await audit(s, who, f"agent.{action}", f"agent:{agent_id}")
            await s.commit()
            plat.bus.publish("agent.activity", agent_id=agent_id, activity=state.activity, detail="paused" if action == "pause" else "")
            return await agent_view(s, agent_id)

    def _known(agent_id: str) -> None:
        if agent_id not in plat.registry.agents:
            raise HTTPException(404, f"unknown agent {agent_id}")

    # ------------------------------------------------------------------ chat


    @app.get("/api/agents/{agent_id}/chat")
    async def chat_history(agent_id: str, limit: int = 50, _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        _known(agent_id)
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(ChatMessage).where(ChatMessage.agent_id == agent_id)
                                    .order_by(ChatMessage.id.desc()).limit(limit))).scalars().all()
        return [{"id": m.id, "role": m.role, "author": m.author, "text": m.text, "created_at": m.created_at.isoformat()} for m in reversed(rows)]

    @app.post("/api/agents/{agent_id}/chat")
    async def chat_send(agent_id: str, body: ChatIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        _known(agent_id)
        author = who.actor if who.kind == "user" else body.author
        run_id = await start_chat_run(plat.db, plat.registry, plat.bus, settings, agent_id, body.text, author)
        return {"run_id": run_id}

    # ------------------------------------------------------------------ tickets



    @app.get("/api/tickets")
    async def list_tickets(status: str | None = None, limit: int = Query(200, le=1000), _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Ticket).order_by(Ticket.id.desc()).limit(limit)
            if status:
                q = q.where(Ticket.status.in_(status.split(",")))
            return [ticket_dict(t) for t in (await s.execute(q)).scalars()]

    def person(who: Identity, author: str) -> str:
        if who.kind == "user":
            return who.actor  # a signed-in person is always themselves, whatever the page sends
        name = "".join(ch for ch in author.strip() if ch.isalnum() or ch in " ._-")[:48].strip()
        return f"human:{name or who}"

    async def new_ticket(s, title: str, description: str, priority: str, assignee: str | None, author: str, source: str) -> Ticket:
        if assignee and not assignee.startswith("human:"):
            _known(assignee)
        desk = plat.registry.office.dispatcher
        t = Ticket(title=title, description=description, priority=priority, created_by=author, source=source,
                   assignee=assignee or desk or "unassigned", status="todo" if assignee else "triage")
        s.add(t)
        await s.flush()
        await audit(s, author, "ticket.create", f"ticket:{t.id}", assignee=t.assignee, source=source)
        return t

    @app.post("/api/tickets")
    async def create_ticket(body: TicketIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await new_ticket(s, body.title, body.description, body.priority, body.assignee or None,
                                 person(who, body.author), "manual")
            await s.commit()
        plat.bus.publish("ticket.created", ticket=ticket_dict(t))
        return ticket_dict(t)

    @app.post("/api/intake")
    async def intake(body: IntakeIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        text = body.text.strip()
        first = text.splitlines()[0].strip()
        title = body.title.strip() or (first if len(first) <= 120 else first[:117].rsplit(" ", 1)[0] + "…")
        async with plat.db.sessions() as s:
            t = await new_ticket(s, title, text, body.priority, None, person(who, body.author), "intake")
            await s.commit()
        plat.bus.publish("ticket.created", ticket=ticket_dict(t))
        return ticket_dict(t)

    @app.get("/api/tickets/{ticket_id}")
    async def get_ticket(ticket_id: int, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await s.get(Ticket, ticket_id)
            if t is None:
                raise HTTPException(404, "ticket not found")
            comments = (await s.execute(select(TicketComment).where(TicketComment.ticket_id == ticket_id)
                                        .order_by(TicketComment.id))).scalars()
            children = (await s.execute(select(Ticket).where(Ticket.parent_id == ticket_id).order_by(Ticket.id))).scalars()
            return {**ticket_dict(t), "comments": [comment_dict(c) for c in comments],
                    "children": [ticket_dict(c) for c in children]}

    @app.post("/api/tickets/{ticket_id}/comments")
    async def add_comment(ticket_id: int, body: CommentIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        author = person(who, body.author)
        async with plat.db.sessions() as s:
            t = await s.get(Ticket, ticket_id)
            if t is None:
                raise HTTPException(404, "ticket not found")
            c = TicketComment(ticket_id=t.id, author=author, kind="reply" if t.status == "needs_info" else "note", text=body.text)
            s.add(c)
            if t.status == "needs_info":
                t.status = "triage"  # the front desk routes it again with the answer
            elif body.reopen and t.status in ("blocked", "review") and t.assignee in plat.registry.agents:
                t.status = "todo"  # the agent picks it up again and sees the note
            await audit(s, author, "ticket.comment", f"ticket:{t.id}", status=t.status)
            await s.commit()
        plat.bus.publish("ticket.comment", ticket_id=t.id, author=author, kind=c.kind, text=body.text[:500])
        plat.bus.publish("ticket.updated", ticket=ticket_dict(t))
        return comment_dict(c)

    @app.get("/api/team")
    async def team(_: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            return await team_rows(s, plat.registry)

    @app.patch("/api/tickets/{ticket_id}")
    async def patch_ticket(ticket_id: int, body: TicketPatch, who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await s.get(Ticket, ticket_id)
            if t is None:
                raise HTTPException(404, "ticket not found")
            if body.assignee:
                if not body.assignee.startswith("human:"):
                    _known(body.assignee)
                t.assignee = body.assignee
            if body.status:
                t.status = body.status
                if body.status == "triage" and plat.registry.office.dispatcher:
                    t.assignee = plat.registry.office.dispatcher  # send it back through the front desk
            if body.result is not None:
                t.result = body.result
            await audit(s, who, "ticket.patch", f"ticket:{t.id}", **body.model_dump(exclude_none=True))
            await s.commit()
            plat.bus.publish("ticket.updated", ticket=ticket_dict(t))
            return ticket_dict(t)

    # ------------------------------------------------------------------ approvals


    @app.get("/api/approvals")
    async def list_approvals(status: str = "pending", _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(Approval).where(Approval.status.in_(status.split(","))).order_by(Approval.id.desc()).limit(200))).scalars()
            return [approval_dict(a) for a in rows]

    @app.post("/api/approvals/{approval_id}/decide")
    async def decide(approval_id: int, body: Decision, who: Identity = Depends(auth)) -> dict[str, Any]:
        try:
            decided_by = who.actor if who.kind == "user" else body.decided_by
            a = await plat.runner.resolve_approval(approval_id, body.approve, decided_by, body.note)
        except KeyError:
            raise HTTPException(404, "approval not found")
        except ValueError as e:
            raise HTTPException(409, str(e))
        return approval_dict(a)

    # ------------------------------------------------------------------ runs, usage, reports, memory, audit

    @app.get("/api/runs")
    async def list_runs(agent_id: str | None = None, limit: int = Query(50, le=500), _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Run).order_by(Run.id.desc()).limit(limit)
            if agent_id:
                q = q.where(Run.agent_id == agent_id)
            return [_run_summary(r) for r in (await s.execute(q)).scalars()]

    @app.get("/api/runs/{run_id}")
    async def get_run(run_id: int, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            r = await s.get(Run, run_id)
            if r is None:
                raise HTTPException(404, "run not found")
            transcript = [{k: v for k, v in e.items() if k != "native"} for e in r.transcript]
            return {**_run_summary(r), "transcript": transcript}

    @app.get("/api/usage")
    async def usage(days: int = Query(1, ge=1, le=90), _: Identity = Depends(auth)) -> dict[str, Any]:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        async with plat.db.sessions() as s:
            rows = (await s.execute(
                select(UsageEntry.agent_id, UsageEntry.model, func.count(), func.sum(UsageEntry.input_tokens), func.sum(UsageEntry.output_tokens),
                       func.sum(UsageEntry.cache_read_tokens), func.sum(UsageEntry.cost_usd), func.avg(UsageEntry.latency_ms))
                .where(UsageEntry.ts >= since).group_by(UsageEntry.agent_id, UsageEntry.model))).all()
        items = [{"agent_id": a, "model": m, "calls": c, "input_tokens": i or 0, "output_tokens": o or 0, "cache_read_tokens": cr or 0,
                  "cost_usd": round(cost or 0, 6), "avg_latency_ms": int(lat or 0)} for a, m, c, i, o, cr, cost, lat in rows]
        return {"days": days, "total_cost_usd": round(sum(x["cost_usd"] for x in items), 6), "items": items}

    @app.get("/api/reports")
    async def reports(limit: int = 50, _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(Report).order_by(Report.id.desc()).limit(limit))).scalars()
            return [{"id": r.id, "agent_id": r.agent_id, "kind": r.kind, "title": r.title, "body_md": r.body_md,
                     "created_at": r.created_at.isoformat()} for r in rows]

    @app.get("/api/memory")
    async def memories(scope: str = "shared", status: str = "proposed,active", _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(Memory).where(Memory.scope == scope, Memory.status.in_(status.split(",")))
                                    .order_by(Memory.id.desc()).limit(200))).scalars()
            return [{"id": m.id, "agent_id": m.agent_id, "scope": m.scope, "status": m.status, "content": m.content,
                     "created_at": m.created_at.isoformat()} for m in rows]

    @app.post("/api/memory/{memory_id}/{action}")
    async def memory_decide(memory_id: int, action: Literal["promote", "reject"], who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            m = await s.get(Memory, memory_id)
            if m is None:
                raise HTTPException(404, "memory not found")
            m.status = "active" if action == "promote" else "rejected"
            await audit(s, who, f"memory.{action}", f"memory:{m.id}")
            await s.commit()
            return {"id": m.id, "status": m.status}

    @app.get("/api/audit")
    async def audit_log(limit: int = Query(100, le=1000), _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit))).scalars()
            return [{"id": a.id, "ts": a.ts.isoformat(), "actor": a.actor, "action": a.action, "target": a.target,
                     "detail": a.detail, "hash": a.hash} for a in rows]

    @app.post("/api/knowledge/reindex")
    async def reindex(who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            n = await index_directory(s, settings.knowledge_dir)
            await audit(s, who, "knowledge.reindex", "", documents=n)
            await s.commit()
        return {"documents": n}

    # ------------------------------------------------------------------ live events

    office_api.register(app, plat, settings, auth)
    staff_api.register(app, plat, settings, auth)

    @app.websocket("/ws")
    async def ws(socket: WebSocket) -> None:
        # Browsers do not apply CORS to WebSockets: refuse pages from other origins.
        if not authn.origin_allowed(socket.headers.get("origin"), socket.headers.get("host"), settings):
            await socket.close(code=4403)
            return
        await socket.accept()
        cookie = socket.cookies.get(COOKIE)
        who = await identify(cookie, "")
        if who is None and settings.api_token:
            # A machine client sends its token in the first message, not the URL, so it stays out of access logs.
            try:
                first = await asyncio.wait_for(socket.receive_json(), timeout=5)
            except Exception:
                first = {}
            if machine("Bearer " + str(first.get("token", ""))):
                who = Identity.make("api-token", "token")
        if who is None or (who.kind == "user" and who.must_change_password):
            await socket.close(code=4401)
            return
        q = plat.bus.subscribe()
        try:
            await socket.send_json({"type": "ready", "ts": datetime.now(timezone.utc).isoformat()})
            while True:
                try:
                    event = await asyncio.wait_for(q.get(), timeout=45)
                except asyncio.TimeoutError:
                    # Quiet moment: make sure the person is still signed in (signed out, disabled or expired closes the stream).
                    if who.kind == "user" and await identify(cookie, "") is None:
                        await socket.close(code=4401)
                        return
                    continue
                await socket.send_json(event)
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            plat.bus.unsubscribe(q)

    return app


def _run_summary(r: Run) -> dict[str, Any]:
    return {"id": r.id, "agent_id": r.agent_id, "ticket_id": r.ticket_id, "kind": r.kind, "status": r.status,
            "model_alias": r.model_alias, "turns": r.turns, "cost_usd": round(r.cost_usd, 6), "tainted": r.tainted,
            "final_text": r.final_text, "error": r.error, "created_at": r.created_at.isoformat(),
            "finished_at": r.finished_at.isoformat() if r.finished_at else None}
