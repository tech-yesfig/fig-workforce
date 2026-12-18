"""Sign-in and user management. Everything here is a security property, so each one has a test."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from workforce import auth
from workforce.config import Settings
from workforce.db import AuditLog, Session, User, utcnow
from workforce.llm.scripted_provider import ScriptedProvider
from workforce.main import create_app
from workforce.platform import Platform

EMAIL, PASSWORD = "admin@example.test", "correct horse battery"
ORIGIN = {"Origin": "http://t"}


async def office(tmp_path: Path, **kw):
    kw.setdefault("admin_email", EMAIL)
    kw.setdefault("admin_password", PASSWORD)
    settings = Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/t.db", worker_enabled=False, playtest_dir=tmp_path / "pt", **kw)
    plat = Platform.build(settings, {"anthropic": ScriptedProvider()})
    await plat.init()
    app = create_app(settings, plat)
    return plat, app, httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


async def sign_in(client: httpx.AsyncClient, email: str = EMAIL, password: str = PASSWORD) -> httpx.Response:
    return await client.post("/api/auth/login", json={"email": email, "password": password}, headers=ORIGIN)


def test_password_hashing():
    h = auth.hash_password("a long enough password")
    assert h.startswith("scrypt$") and "a long enough password" not in h
    assert auth.verify_password("a long enough password", h)
    assert not auth.verify_password("a long enough passwor", h)
    assert not auth.verify_password("x", "not-a-hash") and not auth.verify_password("x", "")
    assert auth.hash_password("a long enough password") != h  # salted
    with pytest.raises(auth.AuthError):
        auth.check_password("short")
    assert len(auth.generate_password()) >= 20


async def test_every_route_needs_sign_in(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        open_paths = {"/api/health", "/api/auth/login", "/api/auth/logout", "/api/hooks/{conn_id}"}
        checked = 0
        for route in app.routes:
            path = getattr(route, "path", "")
            if not path.startswith("/api/") or path in open_paths:
                continue
            for method in getattr(route, "methods", set()) - {"HEAD", "OPTIONS"}:
                url = path.replace("{agent_id}", "ENG-01").replace("{action}", "promote").replace("{name}", "01-x.png")
                for key in ("ticket_id", "approval_id", "run_id", "memory_id", "user_id", "conn_id", "signal_id", "incident_id", "draft_id", "playtest_id"):
                    url = url.replace("{" + key + "}", "1")
                r = await client.request(method, url, json={}, headers=ORIGIN)
                assert r.status_code == 401, f"{method} {path} answered {r.status_code} without sign-in"
                checked += 1
        assert checked > 50
        health = (await client.get("/api/health")).json()
        assert health["ok"] and health["sign_in"] is True and "token" not in str(health).lower()


async def test_login_sets_a_locked_down_cookie(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        assert (await sign_in(client, password="wrong password!!")).status_code == 401
        assert (await sign_in(client, email="nobody@example.test")).status_code == 401
        r = await sign_in(client)
        assert r.status_code == 200 and r.json()["user"]["email"] == EMAIL and "password" not in r.text.lower().replace("must_change_password", "")
        cookie = r.headers["set-cookie"].lower()
        assert "httponly" in cookie and "samesite=strict" in cookie and "path=/" in cookie
        assert (await client.get("/api/auth/me")).json()["user"]["email"] == EMAIL
        assert (await client.get("/api/office")).status_code == 200
        async with plat.db.sessions() as s:  # only a hash of the session token is stored
            stored = (await s.execute(select(Session.token_hash))).scalar()
            assert stored and stored != client.cookies["wf_session"] and stored == auth.token_hash(client.cookies["wf_session"])
            actions = [a.action for a in (await s.execute(select(AuditLog))).scalars()]
            assert "auth.login" in actions and actions.count("auth.login_failed") == 2
        assert (await client.post("/api/auth/logout", headers=ORIGIN)).status_code == 200
        assert (await client.get("/api/office")).status_code == 401


async def test_secure_cookie_behind_https(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        r = await client.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, headers={**ORIGIN, "X-Forwarded-Proto": "https"})
        assert "secure" in r.headers["set-cookie"].lower()


async def test_other_sites_cannot_use_the_session(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        assert (await client.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, headers={"Origin": "https://evil.example"})).status_code == 403
        await sign_in(client)
        evil = {"Origin": "https://evil.example"}
        assert (await client.post("/api/tickets", json={"title": "Injected"}, headers=evil)).status_code == 403
        assert (await client.post("/api/users", json={"email": "x@evil.example"}, headers=evil)).status_code == 403
        assert (await client.post("/api/tickets", json={"title": "Mine"}, headers=ORIGIN)).status_code == 200
        t = (await client.post("/api/tickets", json={"title": "Spoofed author", "author": "Somebody Else"}, headers=ORIGIN)).json()
        assert t["created_by"] == "human:admin"  # the signed-in person, not what the page claimed


async def test_login_rate_limit(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        for _ in range(5):
            assert (await sign_in(client, password="wrong password!!")).status_code == 401
        blocked = await sign_in(client)  # even the right password waits
        assert blocked.status_code == 429 and int(blocked.headers["retry-after"]) > 0


async def test_sessions_expire_and_die_with_the_account(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        await sign_in(client)
        async with plat.db.sessions() as s:
            sess = (await s.execute(select(Session))).scalar_one()
            sess.expires_at = utcnow() - timedelta(minutes=1)
            await s.commit()
        assert (await client.get("/api/office")).status_code == 401
        await sign_in(client)
        async with plat.db.sessions() as s:  # past the absolute cap, activity does not keep it alive
            sess = (await s.execute(select(Session))).scalar_one()
            sess.created_at = utcnow() - timedelta(days=8)
            await s.commit()
        assert (await client.get("/api/office")).status_code == 401
        await sign_in(client)
        async with plat.db.sessions() as s:
            (await s.execute(select(User))).scalar_one().disabled = True
            await s.commit()
        assert (await client.get("/api/office")).status_code == 401
        assert (await sign_in(client)).status_code == 401


async def test_user_management(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        await sign_in(client)
        made = (await client.post("/api/users", json={"email": "New.Person@Example.test", "name": "New Person"}, headers=ORIGIN)).json()
        temp = made["temporary_password"]
        assert made["user"]["email"] == "new.person@example.test" and made["user"]["must_change_password"] and len(temp) >= 20
        assert (await client.post("/api/users", json={"email": "new.person@example.test"}, headers=ORIGIN)).status_code == 400
        assert (await client.post("/api/users", json={"email": "not-an-email"}, headers=ORIGIN)).status_code == 400
        users = (await client.get("/api/users")).json()
        assert len(users) == 2 and all("password" not in k for u in users for k in u if k != "must_change_password")
        me, other = users[0]["id"], users[1]["id"]
        assert (await client.delete(f"/api/users/{me}", headers=ORIGIN)).status_code == 409  # not yourself
        assert (await client.patch(f"/api/users/{me}", json={"disabled": True}, headers=ORIGIN)).status_code == 409

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as second:
            assert (await sign_in(second, "new.person@example.test", temp)).status_code == 200
            # Until the temporary password is changed, nothing else works.
            r = await second.get("/api/office")
            assert r.status_code == 403 and r.json()["detail"] == "password_change_required"
            assert (await second.post("/api/auth/password", json={"current": temp, "new": "short"}, headers=ORIGIN)).status_code == 400
            assert (await second.post("/api/auth/password", json={"current": "wrong", "new": "a brand new password"}, headers=ORIGIN)).status_code == 403
            assert (await second.post("/api/auth/password", json={"current": temp, "new": "a brand new password"}, headers=ORIGIN)).status_code == 200
            assert (await second.get("/api/office")).status_code == 200
            # A reset signs the person out everywhere and forces a change again.
            reset = (await client.post(f"/api/users/{other}/reset-password", headers=ORIGIN)).json()
            assert (await second.get("/api/office")).status_code == 401
            assert (await sign_in(second, "new.person@example.test", "a brand new password")).status_code == 401
            assert (await sign_in(second, "new.person@example.test", reset["temporary_password"])).status_code == 200

        assert (await client.patch(f"/api/users/{other}", json={"disabled": True}, headers=ORIGIN)).json()["disabled"] is True
        assert (await client.delete(f"/api/users/{other}", headers=ORIGIN)).status_code == 200
        assert len((await client.get("/api/users")).json()) == 1


async def test_machine_token_still_works_but_cannot_manage_people(tmp_path):
    plat, app, client = await office(tmp_path, api_token="machine-token-123")
    async with client:
        bearer = {"Authorization": "Bearer machine-token-123"}
        assert (await client.get("/api/office", headers=bearer)).status_code == 200
        assert (await client.get("/api/office", headers={"Authorization": "Bearer nope"})).status_code == 401
        assert (await client.post("/api/tickets", json={"title": "From CI"}, headers=bearer)).status_code == 200
        assert (await client.get("/api/users", headers=bearer)).status_code == 403
        assert (await client.post("/api/users", json={"email": "a@b.test"}, headers=bearer)).status_code == 403
        assert (await client.post("/api/connections", json={"type": "website", "name": "x", "config": {"url": "https://example.com"}}, headers=bearer)).status_code == 403


async def test_first_account_comes_from_settings_once(tmp_path):
    plat, app, client = await office(tmp_path)
    async with client:
        await auth.bootstrap_admin(plat.db, plat.settings)  # a restart does not duplicate or reset it
        async with plat.db.sessions() as s:
            users = (await s.execute(select(User))).scalars().all()
            assert [u.email for u in users] == [EMAIL] and not users[0].must_change_password
            assert PASSWORD not in users[0].password_hash


async def test_websocket_needs_a_session(tmp_path):
    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect

    plat, app, client = await office(tmp_path)
    await client.aclose()
    with TestClient(app, base_url="http://t") as tc:
        with pytest.raises(WebSocketDisconnect) as closed:
            with tc.websocket_connect("/ws") as ws:
                ws.receive_json()
        assert closed.value.code == 4401
        with pytest.raises(WebSocketDisconnect) as closed:
            with tc.websocket_connect("/ws", headers={"Origin": "https://evil.example"}) as ws:
                ws.receive_json()
        assert closed.value.code == 4403
        assert tc.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, headers=ORIGIN).status_code == 200
        with tc.websocket_connect("/ws", headers={"Cookie": f"wf_session={tc.cookies['wf_session']}"}) as ws:
            assert ws.receive_json()["type"] == "ready"
        with pytest.raises(WebSocketDisconnect) as closed:  # a made-up cookie is not a session
            with tc.websocket_connect("/ws", headers={"Cookie": "wf_session=forged"}) as ws:
                ws.receive_json()
        assert closed.value.code == 4401
