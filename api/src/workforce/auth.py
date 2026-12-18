"""Sign-in for the office. Every user is an admin; there are no other roles.

- Passwords are stored as scrypt hashes (standard library), never in clear.
- A session is a random token in an HttpOnly, SameSite=Strict cookie; the database keeps only its
  SHA-256, so a database leak does not hand out live sessions.
- Requests that change something must come from the office's own origin (CSRF guard).
- Failed sign-ins are rate limited per address and per account.
- Machine clients (scripts, the game lab) can still use the shared WORKFORCE_API_TOKEN bearer.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import logging
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .db import Database, Session, User, audit, utcnow

log = logging.getLogger("workforce.auth")

COOKIE = "wf_session"
MIN_PASSWORD = 12
MAX_PASSWORD = 256
_N, _R, _P, _DKLEN = 2**15, 8, 1, 32
_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,189}\.[^@\s]{2,}$")


class AuthError(ValueError):
    """A sign-in or account problem that is safe to show to the person."""


# ---------------------------------------------------------------- passwords


def _scrypt(password: str, salt: bytes, n: int = _N, r: int = _R, p: int = _P) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=_DKLEN, maxmem=128 * 1024 * 1024)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = _scrypt(password, salt)
    return f"scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, digest = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(digest)
        got = _scrypt(password, base64.b64decode(salt), int(n), int(r), int(p))
    except Exception:
        return False
    return hmac.compare_digest(got, expected)


# Verified against when the account does not exist, so a wrong email takes as long as a wrong password.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise AuthError(f"Use at least {MIN_PASSWORD} characters")
    if len(password) > MAX_PASSWORD:
        raise AuthError(f"Use at most {MAX_PASSWORD} characters")


def generate_password() -> str:
    return secrets.token_urlsafe(18)  # 24 characters, about 144 bits


def normalize_email(email: str) -> str:
    email = email.strip().lower()
    if len(email) > 254 or not _EMAIL.match(email):
        raise AuthError("That does not look like an email address")
    return email


def clean_name(name: str, email: str = "") -> str:
    """Display name shown on tickets as human:<name>. Letters, digits, space, dot, dash, underscore."""
    name = "".join(ch for ch in (name or "").strip() if ch.isalnum() or ch in " ._-")[:48].strip()
    if not name and email:
        name = "".join(ch for ch in email.split("@")[0] if ch.isalnum() or ch in "._-")[:48]
    return name or "user"


# ---------------------------------------------------------------- rate limit


class LoginLimiter:
    """Sliding-window counter of failed sign-ins, kept in memory (one API process in the pilot)."""

    WINDOW = 15 * 60
    LIMITS = {"pair": 5, "email": 25, "ip": 30}

    def __init__(self) -> None:
        self.fails: dict[str, deque[float]] = defaultdict(deque)

    def _keys(self, ip: str, email: str) -> dict[str, str]:
        return {"pair": f"p:{ip}|{email}", "email": f"e:{email}", "ip": f"i:{ip}"}

    def retry_after(self, ip: str, email: str) -> int:
        now = time.monotonic()
        wait = 0
        for kind, key in self._keys(ip, email).items():
            q = self.fails.get(key)
            if not q:
                continue
            while q and now - q[0] > self.WINDOW:
                q.popleft()
            if len(q) >= self.LIMITS[kind]:
                wait = max(wait, int(self.WINDOW - (now - q[0])) + 1)
        return wait

    def fail(self, ip: str, email: str) -> None:
        now = time.monotonic()
        for key in self._keys(ip, email).values():
            self.fails[key].append(now)
        if len(self.fails) > 50_000:  # an attacker spraying addresses must not grow this forever
            self.fails.clear()

    def ok(self, ip: str, email: str) -> None:
        self.fails.pop(self._keys(ip, email)["pair"], None)


# ---------------------------------------------------------------- identity


class Identity(str):
    """Who is calling. Behaves as its label (used as the audit actor) and carries the details."""

    kind: str = "open"  # user | token | open
    user_id: int | None = None
    email: str = ""
    must_change_password: bool = False
    session_hash: str = ""

    @classmethod
    def make(cls, label: str, kind: str, user: User | None = None, session_hash: str = "") -> "Identity":
        me = cls(label)
        me.kind = kind
        if user is not None:
            me.user_id, me.email, me.must_change_password = user.id, user.email, user.must_change_password
        me.session_hash = session_hash
        return me

    @property
    def actor(self) -> str:
        return f"human:{self}" if self.kind == "user" else str(self)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def create_session(s: AsyncSession, user: User, settings: Settings, user_agent: str = "") -> str:
    now = utcnow()
    await s.execute(delete(Session).where(Session.expires_at < now))  # tidy up while we are here
    token = secrets.token_urlsafe(32)
    s.add(Session(token_hash=token_hash(token), user_id=user.id, created_at=now, last_seen_at=now,
                  expires_at=now + timedelta(hours=settings.session_hours), user_agent=user_agent[:200]))
    user.last_login_at = now
    return token


# Recently checked sign-ins, so each request does not pay two database round trips (the database can be
# far away). Entries live CACHE_SECONDS at most; sign-out, password changes and user changes call forget().
CACHE_SECONDS = 20.0
_seen: dict[str, tuple[float, Identity]] = {}


def forget() -> None:
    """Drop every cached sign-in. Call after anything that ends a session or changes a user."""
    _seen.clear()


async def session_identity(s: AsyncSession, token: str, settings: Settings) -> Identity | None:
    """The signed-in user for a cookie value, or None. Sliding expiry with an absolute cap."""
    if not token or len(token) > 200:
        return None
    th = token_hash(token)
    hit = _seen.get(th)
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    sess = await s.get(Session, th)
    if sess is None:
        return None
    now = utcnow()
    hard_stop = _aware(sess.created_at) + timedelta(days=settings.session_max_days)
    if _aware(sess.expires_at) < now or hard_stop < now:
        await s.delete(sess)
        await s.commit()
        return None
    user = await s.get(User, sess.user_id)
    if user is None or user.disabled:
        return None
    if now - _aware(sess.last_seen_at) > timedelta(minutes=1):  # at most one write a minute per session
        sess.last_seen_at = now
        sess.expires_at = min(now + timedelta(hours=settings.session_hours), hard_stop)
        await s.commit()
    who = Identity.make(user.name or user.email, "user", user, th)
    if len(_seen) > 500:
        _seen.clear()
    _seen[th] = (time.monotonic(), who)
    return who


async def revoke_sessions(s: AsyncSession, user_id: int, keep: str = "") -> None:
    forget()
    q = delete(Session).where(Session.user_id == user_id)
    if keep:
        q = q.where(Session.token_hash != keep)
    await s.execute(q)


def origin_allowed(origin: str | None, host: str | None, settings: Settings) -> bool:
    """True when a browser request comes from the office itself. No Origin header = not a browser page."""
    if not origin:
        return True
    if origin in settings.cors_origins:
        return True
    return bool(host) and urlparse(origin).netloc == host


def cookie_secure(scheme: str, forwarded_proto: str | None, settings: Settings) -> bool:
    mode = settings.cookie_secure.strip().lower()
    if mode in ("true", "1", "yes"):
        return True
    if mode in ("false", "0", "no"):
        return False
    return scheme == "https" or (forwarded_proto or "").split(",")[0].strip() == "https"


# ---------------------------------------------------------------- accounts


async def authenticate(s: AsyncSession, email: str, password: str) -> User | None:
    user = (await s.execute(select(User).where(User.email == email))).scalar()
    stored = user.password_hash if user else _DUMMY_HASH
    ok = await asyncio.to_thread(verify_password, password[:MAX_PASSWORD + 1], stored)
    if user is None or user.disabled or not ok:
        return None
    return user


async def create_user(s: AsyncSession, email: str, name: str, password: str, created_by: str,
                      must_change: bool = False) -> User:
    email = normalize_email(email)
    check_password(password)
    if (await s.execute(select(User.id).where(User.email == email))).first():
        raise AuthError("Someone with that email already has an account")
    user = User(email=email, name=clean_name(name, email), password_hash=await asyncio.to_thread(hash_password, password),
                created_by=created_by[:64], must_change_password=must_change)
    s.add(user)
    await s.flush()
    await audit(s, created_by, "user.create", f"user:{user.id}", email=email)
    return user


async def set_password(s: AsyncSession, user: User, password: str, by: str, must_change: bool = False,
                       keep_session: str = "") -> None:
    check_password(password)
    user.password_hash = await asyncio.to_thread(hash_password, password)
    user.must_change_password = must_change
    await revoke_sessions(s, user.id, keep=keep_session)  # other browsers are signed out
    await audit(s, by, "user.password", f"user:{user.id}", reset=must_change)


async def active_users(s: AsyncSession) -> int:
    return int((await s.execute(select(func.count()).select_from(User).where(User.disabled.is_(False)))).scalar() or 0)


async def bootstrap_admin(db: Database, settings: Settings) -> None:
    """Create the first account from WORKFORCE_ADMIN_EMAIL / WORKFORCE_ADMIN_PASSWORD if it is missing."""
    async with db.sessions() as s:
        if settings.admin_email and settings.admin_password:
            try:
                email = normalize_email(settings.admin_email)
                if not (await s.execute(select(User.id).where(User.email == email))).first():
                    await create_user(s, email, "", settings.admin_password, "bootstrap")
                    await s.commit()
                    log.info("created the first account for %s", email)
            except AuthError as e:
                log.error("WORKFORCE_ADMIN_EMAIL / WORKFORCE_ADMIN_PASSWORD not usable: %s", e)
        if settings.auth_required and not settings.api_token and await active_users(s) == 0:
            log.warning("sign-in is required but there are no users: set WORKFORCE_ADMIN_EMAIL and "
                        "WORKFORCE_ADMIN_PASSWORD in .env, or run `workforce user add <email>`")


def user_dict(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "disabled": u.disabled,
            "must_change_password": u.must_change_password, "created_by": u.created_by,
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None}
