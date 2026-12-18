"""Sign-in, users, connections, signals, incidents, drafts and playtests: the routes the Setup,
Signals and Approvals screens of the office use. Mounted by main.create_app."""

from __future__ import annotations

import re
import secrets as pysecrets
import time
from collections import defaultdict, deque
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select

from . import auth as authn
from .auth import COOKIE, AuthError, Identity, LoginLimiter
from .brain import draft_dict, incident_dict, signal_dict
from .config import Settings
from .connections import secrets
from .connections.catalog import BUILTINS, PLANNED, READY, TYPES
from .connections.service import connection_dict, save_connection, verify_webhook
from .db import Connection, Draft, Incident, Playtest, Signal, Ticket, TicketComment, User, audit, utcnow
from .db import Session as UserSession
from .platform import Platform
from .runtime.office_tools import playtest_dict
from .runtime.tools import ticket_dict

SHOT = re.compile(r"^[0-9]{2}-[A-Za-z0-9-]{1,30}\.png$")


class LoginIn(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=300)


class PasswordIn(BaseModel):
    current: str = Field(max_length=300)
    new: str = Field(max_length=300)


class UserIn(BaseModel):
    email: str = Field(max_length=320)
    name: str = Field(default="", max_length=80)


class UserPatch(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    disabled: bool | None = None


class ConnectionIn(BaseModel):
    type: str = Field(max_length=32)
    name: str = Field(max_length=80)
    config: dict[str, Any] = Field(default_factory=dict)
    secret: str | None = Field(default=None, max_length=20000)  # None = keep what is stored
    enabled: bool = True
    interval_seconds: int | None = Field(default=None, ge=30, le=7 * 86400)
    agents: list[str] = Field(default_factory=lambda: ["*"], max_length=64)
    trusted: bool = False
    sensitive: bool = False


class MuteIn(BaseModel):
    kind: str = Field(min_length=1, max_length=64)
    hours: float = Field(ge=0, le=24 * 30)  # 0 = unmute


class DraftPatch(BaseModel):
    subject: str | None = Field(default=None, max_length=300)
    body: str | None = Field(default=None, max_length=20000)


class DraftDecision(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=2000)


def register(app: FastAPI, plat: Platform, settings: Settings, auth: Callable[..., Any]) -> None:
    limiter = LoginLimiter()
    hook_hits: dict[int, deque[float]] = defaultdict(deque)

    def people_only(who: Identity = Depends(auth)) -> Identity:
        """Accounts and credentials are managed by signed-in people, never by the machine token."""
        if who.kind == "token":
            raise HTTPException(403, "Sign in as a person to do this")
        return who

    def bad(e: Exception) -> HTTPException:
        return HTTPException(400, str(e))

    # ------------------------------------------------------------------ sign-in

    @app.post("/api/auth/login")
    async def login(body: LoginIn, request: Request, response: Response) -> dict[str, Any]:
        if not authn.origin_allowed(request.headers.get("origin"), request.headers.get("host"), settings):
            raise HTTPException(403, "Sign in from the office itself")
        ip = request.client.host if request.client else "?"
        email = body.email.strip().lower()[:320]
        wait = limiter.retry_after(ip, email)
        if wait:
            raise HTTPException(429, "Too many attempts. Try again later.", headers={"Retry-After": str(wait)})
        async with plat.db.sessions() as s:
            user = await authn.authenticate(s, email, body.password)
            if user is None:
                limiter.fail(ip, email)
                await audit(s, "anonymous", "auth.login_failed", "", email=email[:120], ip=ip)
                await s.commit()
                raise HTTPException(401, "Wrong email or password")
            limiter.ok(ip, email)
            token = await authn.create_session(s, user, settings, request.headers.get("user-agent", ""))
            await audit(s, user.name or user.email, "auth.login", f"user:{user.id}", ip=ip)
            await s.commit()
            out = authn.user_dict(user)
        response.set_cookie(COOKIE, token, httponly=True, samesite="strict", path="/", max_age=settings.session_max_days * 86400,
                            secure=authn.cookie_secure(request.url.scheme, request.headers.get("x-forwarded-proto"), settings))
        response.headers["Cache-Control"] = "no-store"
        return {"user": out}

    @app.post("/api/auth/logout")
    async def logout(request: Request, response: Response) -> dict[str, bool]:
        if not authn.origin_allowed(request.headers.get("origin"), request.headers.get("host"), settings):
            raise HTTPException(403, "Sign out from the office itself")
        token = request.cookies.get(COOKIE, "")
        if token:
            async with plat.db.sessions() as s:
                await s.execute(delete(UserSession).where(UserSession.token_hash == authn.token_hash(token)))
                authn.forget()
                await s.commit()
        response.delete_cookie(COOKIE, path="/")
        return {"ok": True}

    @app.get("/api/auth/me")
    async def me(who: Identity = Depends(auth)) -> dict[str, Any]:
        if who.kind != "user":
            return {"user": None, "mode": who.kind}
        async with plat.db.sessions() as s:
            user = await s.get(User, who.user_id)
            return {"user": authn.user_dict(user) if user else None, "mode": "user"}

    @app.post("/api/auth/password")
    async def change_password(body: PasswordIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        if who.kind != "user":
            raise HTTPException(403, "Sign in as a person to do this")
        async with plat.db.sessions() as s:
            user = await authn.authenticate(s, who.email, body.current)
            if user is None:
                raise HTTPException(403, "The current password is not right")
            if body.new == body.current:
                raise HTTPException(400, "Choose a password you have not just used")
            try:
                await authn.set_password(s, user, body.new, who, keep_session=who.session_hash)
            except AuthError as e:
                raise bad(e) from e
            await s.commit()
            authn.forget()  # must_change_password is part of the cached sign-in
            return {"user": authn.user_dict(user)}

    # ------------------------------------------------------------------ users (everyone is an admin)

    @app.get("/api/users")
    async def list_users(_: Identity = Depends(people_only)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            return [authn.user_dict(u) for u in (await s.execute(select(User).order_by(User.id))).scalars()]

    @app.post("/api/users")
    async def add_user(body: UserIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        password = authn.generate_password()
        async with plat.db.sessions() as s:
            try:
                user = await authn.create_user(s, body.email, body.name, password, who, must_change=True)
            except AuthError as e:
                raise bad(e) from e
            await s.commit()
            # Shown once, to the person creating the account, to pass on. It must be changed at first sign-in.
            return {"user": authn.user_dict(user), "temporary_password": password}

    async def _user(s: Any, user_id: int) -> User:
        user = await s.get(User, user_id)
        if user is None:
            raise HTTPException(404, "No such user")
        return user

    async def _not_last(s: Any, user: User) -> None:
        if not user.disabled and await authn.active_users(s) <= 1:
            raise HTTPException(409, "This is the only account that can sign in. Add another one first.")

    @app.patch("/api/users/{user_id}")
    async def edit_user(user_id: int, body: UserPatch, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            user = await _user(s, user_id)
            if body.name is not None:
                user.name = authn.clean_name(body.name, user.email)
            if body.disabled is not None and body.disabled != user.disabled:
                if body.disabled:
                    if user.id == who.user_id:
                        raise HTTPException(409, "You cannot turn off your own account")
                    await _not_last(s, user)
                    await authn.revoke_sessions(s, user.id)
                user.disabled = body.disabled
                authn.forget()
            await audit(s, who, "user.update", f"user:{user.id}", **body.model_dump(exclude_none=True))
            await s.commit()
            authn.forget()
            return authn.user_dict(user)

    @app.post("/api/users/{user_id}/reset-password")
    async def reset_password(user_id: int, who: Identity = Depends(people_only)) -> dict[str, Any]:
        password = authn.generate_password()
        async with plat.db.sessions() as s:
            user = await _user(s, user_id)
            await authn.set_password(s, user, password, who, must_change=True, keep_session=who.session_hash if user.id == who.user_id else "")
            await s.commit()
            authn.forget()
            return {"user": authn.user_dict(user), "temporary_password": password}

    @app.delete("/api/users/{user_id}")
    async def remove_user(user_id: int, who: Identity = Depends(people_only)) -> dict[str, bool]:
        async with plat.db.sessions() as s:
            user = await _user(s, user_id)
            if user.id == who.user_id:
                raise HTTPException(409, "You cannot delete your own account")
            await _not_last(s, user)
            await authn.revoke_sessions(s, user.id)
            await audit(s, who, "user.delete", f"user:{user.id}", email=user.email)
            await s.delete(user)
            authn.forget()
            await s.commit()
        return {"ok": True}

    # ------------------------------------------------------------------ connections

    @app.get("/api/connections/catalog")
    async def catalog(_: Identity = Depends(auth)) -> dict[str, Any]:
        # MCP servers are added like any connection; the web reader is made once by the office itself.
        extra = [t.public() for t in BUILTINS if t.id == "mcp"]
        return {"ready": [t.public() for t in READY] + extra, "planned": [t.public() for t in PLANNED],
                "can_store_secrets": bool(settings.secret_key), "code_roots": [str(p) for p in settings.code_roots],
                "private_targets": settings.allow_private_targets}

    @app.get("/api/connections")
    async def list_connections(_: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            return [connection_dict(c) for c in (await s.execute(select(Connection).order_by(Connection.id))).scalars()]

    async def _conn(s: Any, conn_id: int) -> Connection:
        c = await s.get(Connection, conn_id)
        if c is None:
            raise HTTPException(404, "No such connection")
        return c

    async def _save(s: Any, who: Identity, body: ConnectionIn, conn: Connection | None) -> tuple[Connection, str]:
        made = ""
        secret = body.secret
        if body.type == "webhook" and conn is None and not (secret or "").strip():
            secret = made = pysecrets.token_urlsafe(32)  # the sender signs with this; shown once
        try:
            c = await save_connection(s, settings, who, conn=conn, type_id=body.type, name=body.name, config=body.config, secret=secret,
                                      enabled=body.enabled, interval_seconds=body.interval_seconds, agents=body.agents, trusted=body.trusted,
                                      sensitive=body.sensitive, known_agents=set(plat.registry.agents),
                                      default_all=plat.registry.legacy)
        except (ValueError, secrets.SecretError) as e:
            raise bad(e) from e
        return c, made

    @app.post("/api/connections")
    async def add_connection(body: ConnectionIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            c, made = await _save(s, who, body, None)
            await s.commit()
            out = connection_dict(c)
        plat.staff.reload_soon()  # plugin access and tools changed
        plat.bus.publish("connection.updated", connection=out)
        return {**out, **({"signing_secret": made} if made else {})}

    @app.put("/api/connections/{conn_id}")
    async def edit_connection(conn_id: int, body: ConnectionIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            c = await _conn(s, conn_id)
            if body.type != c.type:
                raise HTTPException(400, "A connection's type cannot change. Add a new one instead.")
            c, _ = await _save(s, who, body, c)
            await s.commit()
            out = connection_dict(c)
        plat.staff.reload_soon()  # plugin access and tools changed
        plat.bus.publish("connection.updated", connection=out)
        return out

    @app.delete("/api/connections/{conn_id}")
    async def remove_connection(conn_id: int, who: Identity = Depends(people_only)) -> dict[str, bool]:
        async with plat.db.sessions() as s:
            c = await _conn(s, conn_id)
            await audit(s, who, "connection.delete", f"connection:{c.id}", name=c.name, type=c.type)
            await s.delete(c)  # its signals stay as history
            await s.commit()
        plat.staff.reload_soon()  # plugin access and tools changed
        plat.bus.publish("connection.updated", connection={"id": conn_id, "deleted": True})
        return {"ok": True}

    @app.post("/api/connections/{conn_id}/test")
    async def test_connection(conn_id: int, _: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            c = await _conn(s, conn_id)
            return await plat.connections.test(c)

    @app.post("/api/connections/{conn_id}/check")
    async def check_now(conn_id: int, who: Identity = Depends(auth)) -> dict[str, Any]:
        """Look at this connection now instead of waiting for its next turn."""
        async with plat.db.sessions() as s:
            await _conn(s, conn_id)
        await plat.connections.poll(conn_id)
        async with plat.db.sessions() as s:
            return connection_dict(await _conn(s, conn_id))

    @app.post("/api/connections/{conn_id}/mute")
    async def mute(conn_id: int, body: MuteIn, who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            c = await _conn(s, conn_id)
            mutes = dict(c.mutes or {})
            if body.hours:
                mutes[body.kind] = time.time() + body.hours * 3600
            else:
                mutes.pop(body.kind, None)
            c.mutes = mutes
            await audit(s, who, "connection.mute", f"connection:{c.id}", kind=body.kind, hours=body.hours)
            await s.commit()
            out = connection_dict(c)
        plat.bus.publish("connection.updated", connection=out)
        return out

    @app.post("/api/connections/{conn_id}/playtest")
    async def request_playtest(conn_id: int, who: Identity = Depends(auth)) -> dict[str, Any]:
        """A person asks for a game to be played now."""
        async with plat.db.sessions() as s:
            c = await _conn(s, conn_id)
            if c.type != "game":
                raise HTTPException(400, "Only a game can be playtested")
            if "GAM-01" not in plat.registry.agents:
                raise HTTPException(409, "There is no Playtest Agent in this office")
            t = Ticket(title=f"Playtest {c.config['title']}", priority="normal", assignee="GAM-01", created_by=who.actor, source="manual",
                       description=f"Play {c.config['title']} now: yourself for a few minutes, then the explorer and chaos bots. "
                                   "Report bugs, feedback and recommendations.")
            s.add(t)
            await s.flush()
            await audit(s, who, "ticket.create", f"ticket:{t.id}", assignee=t.assignee, source="playtest")
            await s.commit()
            out = ticket_dict(t)
        plat.bus.publish("ticket.created", ticket=out)
        return out

    @app.post("/api/hooks/{conn_id}", status_code=202)
    async def webhook(conn_id: int, request: Request) -> dict[str, Any]:
        """Incoming webhook. Not behind sign-in: the sender proves itself by signing the body."""
        hits = hook_hits[conn_id]
        now = time.monotonic()
        while hits and now - hits[0] > 60:
            hits.popleft()
        if len(hits) >= 60:
            raise HTTPException(429, "Too many messages")
        hits.append(now)
        if int(request.headers.get("content-length") or 0) > 262_144:
            raise HTTPException(413, "Message too large")
        body = await request.body()
        if len(body) > 262_144:
            raise HTTPException(413, "Message too large")
        signature = request.headers.get("x-signature") or request.headers.get("x-hub-signature-256") or ""
        async with plat.db.sessions() as s:
            c = await s.get(Connection, conn_id)
            secret = ""
            if c is not None and c.type == "webhook" and c.enabled:
                try:
                    secret = secrets.reveal(c.secret, settings.secret_key)
                except secrets.SecretError:
                    secret = ""
            if c is None or not verify_webhook(secret, body, signature):  # same answer for "no such hook" and "bad signature"
                raise HTTPException(401, "Signature missing or wrong")
            signal_id = await plat.connections.ingest_webhook(s, c, body, request.headers.get("content-type", ""))
            await s.commit()
        return {"accepted": True, "signal_id": signal_id}

    # ------------------------------------------------------------------ signals, incidents, the big picture

    @app.get("/api/signals")
    async def list_signals(status: str | None = None, kind: str | None = None, connection_id: int | None = None,
                           limit: int = Query(100, ge=1, le=500), _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Signal).order_by(Signal.id.desc()).limit(limit)
            if status:
                q = q.where(Signal.status.in_(status.split(",")))
            if kind:
                q = q.where(Signal.kind.like(kind.replace("*", "%")))
            if connection_id is not None:
                q = q.where(Signal.connection_id == connection_id)
            return [signal_dict(x) for x in (await s.execute(q)).scalars()]

    @app.get("/api/signals/{signal_id}")
    async def get_signal(signal_id: int, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            x = await s.get(Signal, signal_id)
            if x is None:
                raise HTTPException(404, "No such signal")
            return signal_dict(x, full=True)

    @app.get("/api/incidents")
    async def list_incidents(status: str = "open", _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Incident).where(Incident.status.in_(status.split(","))).order_by(Incident.id.desc()).limit(100)
            return [incident_dict(i) for i in (await s.execute(q)).scalars()]

    @app.post("/api/incidents/{incident_id}/{action}")
    async def incident_action(incident_id: int, action: Literal["acknowledge", "resolve"], who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            i = await s.get(Incident, incident_id)
            if i is None:
                raise HTTPException(404, "No such incident")
            if action == "acknowledge":
                i.acknowledged_by = who.actor[:64]
            elif i.status == "open":
                i.status, i.resolved_at = "resolved", utcnow()
            await audit(s, who, f"incident.{action}", f"incident:{i.id}")
            await s.commit()
            out = incident_dict(i)
        plat.bus.publish("incident.updated", incident=out)
        return out

    @app.get("/api/situation")
    async def situation(_: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            return await plat.brain.situation(s)

    @app.get("/api/readiness")
    async def readiness(_: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            conns = list((await s.execute(select(Connection))).scalars())
        return plat.brain.readiness(conns)

    @app.get("/api/playbook")
    async def playbook(_: Identity = Depends(auth)) -> dict[str, Any]:
        return plat.brain.playbook.model_dump()

    # ------------------------------------------------------------------ drafts (the office never sends)

    @app.get("/api/drafts")
    async def list_drafts(status: str = "pending", _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Draft).where(Draft.status.in_(status.split(","))).order_by(Draft.id.desc()).limit(200)
            return [draft_dict(d) for d in (await s.execute(q)).scalars()]

    async def _draft(s: Any, draft_id: int) -> Draft:
        d = await s.get(Draft, draft_id)
        if d is None:
            raise HTTPException(404, "No such draft")
        return d

    @app.patch("/api/drafts/{draft_id}")
    async def edit_draft(draft_id: int, body: DraftPatch, who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            d = await _draft(s, draft_id)
            if d.status not in ("pending", "approved"):
                raise HTTPException(409, "This draft is closed")
            if body.subject is not None:
                d.subject = body.subject
            if body.body is not None:
                d.body = body.body
            await audit(s, who, "draft.edit", f"draft:{d.id}")
            await s.commit()
            return draft_dict(d)

    @app.post("/api/drafts/{draft_id}/decide")
    async def decide_draft(draft_id: int, body: DraftDecision, who: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            d = await _draft(s, draft_id)
            if d.status != "pending":
                raise HTTPException(409, "This draft was already decided")
            d.status, d.decided_by, d.decision_note, d.decided_at = ("approved" if body.approve else "rejected"), who.actor[:64], body.note, utcnow()
            await _note_ticket(s, d, f"{who.actor} {'approved' if body.approve else 'rejected'} the drafted reply to {d.to}."
                               + (f" Note: {body.note}" if body.note else "")
                               + (" It is ready for a person to send." if body.approve else ""), done=not body.approve)
            await audit(s, who, "draft.decide", f"draft:{d.id}", approve=body.approve)
            await s.commit()
            out = draft_dict(d)
        plat.bus.publish("draft.decided", draft=out)
        return out

    @app.post("/api/drafts/{draft_id}/sent")
    async def draft_sent(draft_id: int, who: Identity = Depends(auth)) -> dict[str, Any]:
        """A person records that they sent the approved reply themselves, from their own mail."""
        async with plat.db.sessions() as s:
            d = await _draft(s, draft_id)
            if d.status != "approved":
                raise HTTPException(409, "Approve the draft first")
            d.status = "sent"
            await _note_ticket(s, d, f"{who.actor} sent the reply to {d.to}.", done=True)
            await audit(s, who, "draft.sent", f"draft:{d.id}")
            await s.commit()
            out = draft_dict(d)
        plat.bus.publish("draft.decided", draft=out)
        return out

    async def _note_ticket(s: Any, d: Draft, text: str, done: bool) -> None:
        if not d.ticket_id:
            return
        t = await s.get(Ticket, d.ticket_id)
        if t is None:
            return
        s.add(TicketComment(ticket_id=t.id, author="brain", kind="note", text=text))
        if done and t.status in ("review", "doing", "blocked"):
            t.status = "done"
        plat.bus.publish("ticket.comment", ticket_id=t.id, author="brain", kind="note", text=text)
        plat.bus.publish("ticket.updated", ticket=ticket_dict(t))

    # ------------------------------------------------------------------ playtests

    @app.get("/api/playtests")
    async def list_playtests(game: str | None = None, limit: int = Query(30, ge=1, le=200), _: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            q = select(Playtest).order_by(Playtest.id.desc()).limit(limit)
            if game:
                q = q.where(Playtest.game == game)
            return [playtest_dict(p) for p in (await s.execute(q)).scalars()]

    @app.get("/api/playtests/{playtest_id}/shots/{name}")
    async def playtest_shot(playtest_id: int, name: str, _: Identity = Depends(auth)) -> FileResponse:
        if not SHOT.match(name):
            raise HTTPException(404, "No such screenshot")
        root = Path(settings.playtest_dir).resolve()
        path = (root / str(int(playtest_id)) / name).resolve()
        if root not in path.parents or not path.is_file():
            raise HTTPException(404, "No such screenshot")
        return FileResponse(path, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})

    # Old sessions and signals do not need to be kept forever.
    async def tidy() -> None:
        async with plat.db.sessions() as s:
            await s.execute(delete(UserSession).where(UserSession.expires_at < utcnow()))
            await s.execute(delete(Signal).where(Signal.created_at < utcnow() - timedelta(days=settings.signal_retention_days),
                                                 Signal.status.in_(("noted", "muted", "suppressed"))))
            await s.commit()

    app.state.tidy = tidy
    app.state.types = TYPES
