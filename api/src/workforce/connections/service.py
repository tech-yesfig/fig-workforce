"""Keeps the connections polled and hands what they notice to the brain."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
from datetime import timedelta
from typing import TYPE_CHECKING, Any

from croniter import croniter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import Settings
from ..db import Connection, Database, audit, utcnow
from ..runtime.events import EventBus
from . import secrets
from .catalog import TYPES, clean_config, get_type
from .connectors import POLLERS, REPO, Ctx, PollResult, SignalIn, code_root
from .net import NetError

if TYPE_CHECKING:
    from ..brain import Brain

log = logging.getLogger("workforce.connections")
POLL_TIMEOUT = 150


def connection_dict(c: Connection, with_state: bool = False) -> dict[str, Any]:
    """What the office may see. The credential itself is never in here."""
    d = {"id": c.id, "type": c.type, "type_label": TYPES[c.type].label if c.type in TYPES else c.type, "name": c.name,
         "config": c.config or {}, "secret": secrets.describe(c.secret), "enabled": c.enabled,
         "interval_seconds": c.interval_seconds, "agents": c.agents or [], "trusted": c.trusted, "sensitive": c.sensitive,
         "status": c.status if c.enabled else "paused", "status_detail": c.status_detail, "failures": c.failures,
         "snapshot": c.snapshot or {}, "mutes": c.mutes or {},
         "last_polled_at": c.last_polled_at.isoformat() if c.last_polled_at else None,
         "next_poll_at": c.next_poll_at.isoformat() if c.next_poll_at else None,
         "created_by": c.created_by, "created_at": c.created_at.isoformat() if c.created_at else None}
    if with_state:
        d["state_keys"] = sorted((c.state or {}).keys())
    return d


def validate(type_id: str, config: dict[str, Any], settings: Settings) -> dict[str, Any]:
    """Clean a connection's settings and check the things only this type knows about."""
    cfg = clean_config(type_id, config)
    if type_id == "github":
        bad = [r for r in cfg["repos"] if not REPO.match(r)]
        if bad:
            raise ValueError(f"Repositories must look like owner/name. Check: {', '.join(bad[:3])}")
    if type_id == "local_code":
        try:
            code_root(cfg["path"], settings.code_roots)
        except NetError as e:
            raise ValueError(str(e)) from e
    if type_id == "game":
        cron = cfg.get("smoke_cron") or ""
        if cron and not croniter.is_valid(cron):
            raise ValueError("Automatic smoke test: that is not a cron schedule (example: 0 6 * * *)")
        if cfg.get("viewport") not in ("phone", "tablet", "desktop"):
            cfg["viewport"] = "phone"
        if cfg.get("repo") and not REPO.match(cfg["repo"]):
            raise ValueError("Repository must look like owner/name")
    if type_id == "email":
        cfg["allowed_senders"] = [a.lower() for a in cfg["allowed_senders"]]
        bad = [a for a in cfg["allowed_senders"] if "@" not in a or " " in a]
        if bad:
            raise ValueError(f"Allowed senders must be addresses or @domains. Check: {', '.join(bad[:3])}")
    return cfg


def verify_webhook(secret: str, body: bytes, signature: str) -> bool:
    """HMAC-SHA256 of the raw body, hex, optionally prefixed 'sha256=' (the form GitHub and most senders use)."""
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature.strip().removeprefix("sha256="), expected)


class ConnectionService:
    def __init__(self, db: Database, bus: EventBus, settings: Settings, brain: "Brain"):
        self.db, self.bus, self.settings, self.brain = db, bus, settings, brain
        self._tasks: dict[int, asyncio.Task[None]] = {}
        self._gate = asyncio.Semaphore(4)

    def ctx(self, c: Connection) -> Ctx:
        return Ctx(conn_id=c.id or 0, name=c.name, config=dict(c.config or {}), secret=secrets.reveal(c.secret, self.settings.secret_key),
                   state=dict(c.state or {}), now=utcnow(), allow_private=self.settings.allow_private_targets,
                   code_roots=list(self.settings.code_roots))

    async def tick(self) -> int:
        """Start a poll for every connection that is due. Never waits for them."""
        if not self.settings.connections_enabled:
            return 0
        for cid in [cid for cid, t in self._tasks.items() if t.done()]:
            self._tasks.pop(cid)
        now = utcnow()
        async with self.db.sessions() as s:
            due = (await s.execute(select(Connection.id, Connection.type, Connection.next_poll_at).where(Connection.enabled.is_(True)))).all()
        started = 0
        for cid, ctype, nxt in due:
            if cid in self._tasks or ctype not in POLLERS:
                continue
            if nxt is not None and (nxt if nxt.tzinfo else nxt.replace(tzinfo=now.tzinfo)) > now:
                continue
            self._tasks[cid] = asyncio.create_task(self.poll(cid), name=f"poll-{cid}")
            started += 1
        return started

    async def stop(self) -> None:
        for t in self._tasks.values():
            t.cancel()

    async def wait_idle(self) -> None:
        """Test helper."""
        if self._tasks:
            await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def _run(self, c: Connection) -> PollResult:
        async with self._gate:
            return await asyncio.wait_for(POLLERS[c.type](self.ctx(c)), POLL_TIMEOUT)

    async def poll(self, conn_id: int) -> None:
        """One look at one connection: store what changed, pass signals to the brain, schedule the next look."""
        async with self.db.sessions() as s:
            c = await s.get(Connection, conn_id)
            if c is None or not c.enabled or c.type not in POLLERS:
                return
            was = c.status
            now = utcnow()
            interval = max(TYPES[c.type].min_interval, c.interval_seconds or TYPES[c.type].default_interval)
            try:
                res = await self._run(c)
            except Exception as e:
                secret = ""
                try:
                    secret = secrets.reveal(c.secret, self.settings.secret_key)
                except secrets.SecretError:
                    pass
                plain = isinstance(e, (NetError, secrets.SecretError, ValueError))
                detail = str(e) if plain else ("The check took too long" if isinstance(e, asyncio.TimeoutError) else f"Unexpected error ({type(e).__name__})")
                if not plain:
                    log.exception("poll of connection %s failed", c.name)
                c.failures += 1
                c.status, c.status_detail = ("error" if c.failures >= 3 else "degraded"), secrets.scrub(detail, secret)[:500]
                c.last_polled_at = now
                c.next_poll_at = now + timedelta(seconds=min(interval * 2 ** min(c.failures, 4), 6 * 3600))  # back off
                if c.failures == 3:
                    await self.brain.ingest(s, None, SignalIn(
                        "office.connection.unhealthy", f"The connection “{c.name}” has failed three checks in a row", c.status_detail,
                        "warning", {"connection": c.name, "type": c.type}, dedupe_key=f"conn:{c.id}:{now:%Y%m%d%H%M}",
                        incident_key=f"connection:{c.id}"))
            else:
                if c.failures >= 3:
                    await self.brain.ingest(s, None, SignalIn(
                        "office.connection.recovered", f"The connection “{c.name}” works again", "", "info", {"connection": c.name},
                        dedupe_key=f"connok:{c.id}:{now:%Y%m%d%H%M}", incident_key=f"connection:{c.id}", resolves=True))
                c.failures = 0
                c.state, c.snapshot = _bounded(res.state), _bounded(res.snapshot)
                c.status, c.status_detail = res.status, res.detail[:500]
                c.last_polled_at, c.next_poll_at = now, now + timedelta(seconds=interval)
                for sig in res.signals[:50]:
                    await self.brain.ingest(s, c, sig)
            await s.commit()
            if c.status != was or True:
                self.bus.publish("connection.updated", connection=connection_dict(c))

    async def test(self, c: Connection) -> dict[str, Any]:
        """Try a connection once without saving anything or raising signals."""
        if c.type not in POLLERS:
            return {"ok": True, "detail": "Nothing to check until a message arrives.", "signals": 0}
        try:
            res = await self._run(c)
        except Exception as e:
            secret = ""
            try:
                secret = secrets.reveal(c.secret, self.settings.secret_key)
            except secrets.SecretError:
                pass
            plain = isinstance(e, (NetError, secrets.SecretError, ValueError))
            return {"ok": False, "detail": secrets.scrub(str(e) if plain else f"Unexpected error ({type(e).__name__})", secret)[:500], "signals": 0}
        return {"ok": res.status == "ok", "detail": res.detail, "signals": len(res.signals), "snapshot": _bounded(res.snapshot)}

    async def ingest_webhook(self, s: AsyncSession, c: Connection, body: bytes, content_type: str) -> int | None:
        text = body.decode("utf-8", errors="replace")
        payload: dict[str, Any] = {"body": text[:12000]}
        title = ""
        if "json" in content_type:
            try:
                data = json.loads(text)
                if isinstance(data, dict):
                    title = str(data.get("title") or data.get("subject") or data.get("event") or data.get("action") or "")[:200]
                    payload["fields"] = sorted(data.keys())[:40]
            except ValueError:
                pass
        row = await self.brain.ingest(s, c, SignalIn(
            "webhook.received", f"{c.name}: {title or 'message received'}"[:300], text[:600], "notice", payload,
            dedupe_key="hook:" + hashlib.sha256(body).hexdigest()[:32] + f":{utcnow():%Y%m%d%H%M}"))
        c.last_polled_at, c.status, c.status_detail = utcnow(), "ok", "Last message accepted"
        return row.id if row else None


def _bounded(d: dict[str, Any], limit: int = 200_000) -> dict[str, Any]:
    """Stored state and snapshots stay small no matter what a remote API returns."""
    try:
        if len(json.dumps(d, default=str)) <= limit:
            return d
    except (TypeError, ValueError):
        pass
    return {"note": "too large to store"}


async def save_connection(s: AsyncSession, settings: Settings, who: str, *, conn: Connection | None, type_id: str, name: str,
                          config: dict[str, Any], secret: str | None, enabled: bool, interval_seconds: int | None,
                          agents: list[str], trusted: bool, sensitive: bool, known_agents: set[str],
                          default_all: bool = True) -> Connection:
    spec = get_type(type_id)
    name = " ".join(name.split())[:80]
    if len(name) < 2:
        raise ValueError("Give the connection a name")
    clash = (await s.execute(select(Connection.id).where(Connection.name == name))).scalar()
    if clash and (conn is None or clash != conn.id):
        raise ValueError("Another connection already has that name")
    cfg = validate(type_id, config, settings)
    # Old fixed-agent setups: no list means everyone. Hired staff: no list means nobody until access is given.
    agents = [a for a in dict.fromkeys(agents) if a == "*" or a in known_agents] or (["*"] if default_all else [])
    interval = int(interval_seconds or spec.default_interval)
    if spec.polled:
        interval = max(spec.min_interval, min(interval, 7 * 86400))
    new = conn is None
    if conn is None:
        conn = Connection(type=type_id, name=name, created_by=who[:64], state={}, snapshot={}, mutes={})
        s.add(conn)
    conn.name, conn.config, conn.enabled, conn.interval_seconds = name, cfg, enabled, interval
    conn.agents, conn.trusted, conn.sensitive = agents, trusted, sensitive
    if secret is not None:  # None = leave the stored credential as it is
        conn.secret = secrets.seal(secret, settings.secret_key)
    if spec.secret_required and not conn.secret:
        raise ValueError(f"{spec.secret_label} is required")
    conn.next_poll_at = None  # look again right away with the new settings
    if new:
        conn.status = "new"
    await s.flush()
    await audit(s, who, "connection.create" if new else "connection.update", f"connection:{conn.id}", type=type_id, name=name,
                secret=secrets.describe(conn.secret), enabled=enabled)
    return conn
