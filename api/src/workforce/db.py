"""Database models. One schema for SQLite (local) and Postgres (staging/production)."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import false as sa_false
from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    type_annotation_map = {dict[str, Any]: JSON, list[Any]: JSON}


class AgentState(Base):
    """Runtime state of an agent. The definition itself lives in agents/*.yaml (git)."""

    __tablename__ = "agent_state"
    agent_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    activity: Mapped[str] = mapped_column(String(32), default="idle")  # idle|working|tool|waiting_approval|blocked|error
    activity_detail: Mapped[str] = mapped_column(Text, default="")
    current_ticket_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Ticket(Base):
    """Unit of work. Agents delegate by creating tickets; the office sprint board shows them."""

    __tablename__ = "tickets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    # triage (front desk is routing it) | needs_info (waiting on the requester) | todo | doing |
    # awaiting_approval | review | blocked | done | cancelled
    status: Mapped[str] = mapped_column(String(32), default="todo", index=True)
    priority: Mapped[str] = mapped_column(String(16), default="normal")  # low|normal|high|urgent
    assignee: Mapped[str] = mapped_column(String(64), index=True)  # agent id, or "human:<role>"
    created_by: Mapped[str] = mapped_column(String(64))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("tickets.id"), nullable=True)
    result: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(32), default="manual")  # manual|agent|schedule|chat|webhook|signal
    # True when the text came from outside YesFig (an email, an issue, a web page). Runs on this
    # ticket start as "tainted": writes to shared state then need a human (docs/06).
    untrusted: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa_false())
    signal_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # the stimulus that caused it
    # Follow-up made by an org-board line: {"relationship_id", "behavior", "verb", "of_ticket", "depth", "rejections"}.
    relation: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TicketComment(Base):
    """Conversation on a ticket: requester replies, front-desk questions, routing notes, human notes."""

    __tablename__ = "ticket_comments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id"), index=True)
    author: Mapped[str] = mapped_column(String(64))  # agent id or "human:<name>"
    kind: Mapped[str] = mapped_column(String(16), default="note")  # note|question|routing|reply
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Run(Base):
    """One agent loop execution, with its full transcript so it can pause for approval and resume."""

    __tablename__ = "runs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    ticket_id: Mapped[int | None] = mapped_column(ForeignKey("tickets.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String(16), default="ticket")  # ticket|triage|chat|eval
    # queued | running | awaiting_approval | completed | failed | cancelled | budget_blocked
    status: Mapped[str] = mapped_column(String(32), default="queued", index=True)
    model_alias: Mapped[str] = mapped_column(String(64), default="")
    transcript: Mapped[list[Any]] = mapped_column(JSON, default=list)
    pending_results: Mapped[list[Any]] = mapped_column(JSON, default=list)  # tool results held while waiting
    tainted: Mapped[bool] = mapped_column(Boolean, default=False)  # read untrusted content this run
    turns: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    final_text: Mapped[str] = mapped_column(Text, default="")
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    role: Mapped[str] = mapped_column(String(16))  # human|agent|system
    author: Mapped[str] = mapped_column(String(64))
    text: Mapped[str] = mapped_column(Text)
    run_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Approval(Base):
    """A tool call held for a human decision. The payload shown is exactly what will execute."""

    __tablename__ = "approvals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id"), index=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    tool_call_id: Mapped[str] = mapped_column(String(128))
    tool_name: Mapped[str] = mapped_column(String(64))
    tool_input: Mapped[dict[str, Any]] = mapped_column(JSON)
    tier: Mapped[str] = mapped_column(String(4))
    reason: Mapped[str] = mapped_column(Text, default="")
    tainted_context: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)  # pending|approved|rejected
    decided_by: Mapped[str] = mapped_column(String(64), default="")
    decision_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UsageEntry(Base):
    """Cost ledger: one row per model call."""

    __tablename__ = "usage_ledger"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    run_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    provider: Mapped[str] = mapped_column(String(32))
    model: Mapped[str] = mapped_column(String(128))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cache_read_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cache_write_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)


class Memory(Base):
    """Persistent memory. Agent-scope notes are private; shared notes need human promotion."""

    __tablename__ = "memories"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scope: Mapped[str] = mapped_column(String(16), index=True)  # agent|shared
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    content: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="active")  # active|proposed|rejected
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class KnowledgeDoc(Base):
    __tablename__ = "knowledge_docs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    path: Mapped[str] = mapped_column(String(512), unique=True)
    namespace: Mapped[str] = mapped_column(String(128), index=True)
    title: Mapped[str] = mapped_column(String(300))
    content: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(32), default="general")  # daily|weekly|research|general
    title: Mapped[str] = mapped_column(String(300))
    body_md: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ScheduleState(Base):
    __tablename__ = "schedule_state"
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    last_fired_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    """Append-only, hash-chained log. Each row hashes the previous row's hash plus its own content."""

    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    actor: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(64), index=True)
    target: Mapped[str] = mapped_column(String(128), default="")
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    prev_hash: Mapped[str] = mapped_column(String(64), default="")
    hash: Mapped[str] = mapped_column(String(64))


class User(Base):
    """A person allowed into the office. Every user is an admin; there are no other roles."""

    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)  # stored lower-case
    name: Mapped[str] = mapped_column(String(80), default="")
    password_hash: Mapped[str] = mapped_column(String(256))  # scrypt, see auth.py; never the password
    disabled: Mapped[bool] = mapped_column(Boolean, default=False)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Session(Base):
    """A signed-in browser. Only a SHA-256 of the cookie value is stored."""

    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str] = mapped_column(String(200), default="")


class Connection(Base):
    """Something the office watches: a repo, an inbox, a website, a vendor account. Read-only.

    `config` holds non-secret settings. The credential, if any, is in `secret` either encrypted
    (Fernet, key from WORKFORCE_SECRET_KEY) or as "env:NAME", a pointer to an environment variable.
    The API never returns it.
    """

    __tablename__ = "connections"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    secret: Mapped[str] = mapped_column(Text, default="")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    interval_seconds: Mapped[int] = mapped_column(Integer, default=300)
    agents: Mapped[list[Any]] = mapped_column(JSON, default=lambda: ["*"])  # who may read it with tools
    trusted: Mapped[bool] = mapped_column(Boolean, default=False)  # content written only by YesFig staff
    sensitive: Mapped[bool] = mapped_column(Boolean, default=False)  # personal or health data inside
    status: Mapped[str] = mapped_column(String(16), default="new")  # new|ok|degraded|error|paused
    status_detail: Mapped[str] = mapped_column(Text, default="")
    failures: Mapped[int] = mapped_column(Integer, default=0)  # consecutive failed polls
    state: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # cursors and baselines
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # latest reading, for tools and UI
    mutes: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # signal kind -> muted until (unix time)
    last_polled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_poll_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Signal(Base):
    """One stimulus the brain received: a new issue, an email, a site going down, a low balance."""

    __tablename__ = "signals"
    __table_args__ = (UniqueConstraint("connection_id", "dedupe_key", name="uq_signal_dedupe"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    connection_id: Mapped[int | None] = mapped_column(ForeignKey("connections.id"), nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(80), default="")  # connection name, or "office" for internal ones
    kind: Mapped[str] = mapped_column(String(64), index=True)  # e.g. github.issue.opened, site.down
    severity: Mapped[str] = mapped_column(String(16), default="info")  # info|notice|warning|critical
    title: Mapped[str] = mapped_column(String(300))
    summary: Mapped[str] = mapped_column(Text, default="")
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    url: Mapped[str] = mapped_column(String(1000), default="")
    dedupe_key: Mapped[str] = mapped_column(String(200))
    incident_key: Mapped[str] = mapped_column(String(200), default="", index=True)
    untrusted: Mapped[bool] = mapped_column(Boolean, default=True)
    # new | handled (a rule reacted) | noted (logged only) | held (needs a person) | muted | suppressed
    status: Mapped[str] = mapped_column(String(16), default="new", index=True)
    reaction: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # the reflex trace: rule, steps, ticket
    ticket_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class Incident(Base):
    """Signals about the same ongoing problem, grouped so one outage makes one ticket, not fifty."""

    __tablename__ = "incidents"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(200), index=True)
    title: Mapped[str] = mapped_column(String(300))
    severity: Mapped[str] = mapped_column(String(16), default="warning")
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)  # open|resolved
    ticket_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    count: Mapped[int] = mapped_column(Integer, default=1)
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_by: Mapped[str] = mapped_column(String(64), default="")


class Draft(Base):
    """A reply an agent wrote for a person to send. The office never sends it."""

    __tablename__ = "drafts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(String(16), default="email")
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    signal_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ticket_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    to: Mapped[str] = mapped_column(String(320), default="")
    subject: Mapped[str] = mapped_column(String(300), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")  # what the agent wants the approver to check
    tainted: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)  # pending|approved|rejected|sent
    decided_by: Mapped[str] = mapped_column(String(64), default="")
    decision_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Playtest(Base):
    """One play session of a game by an agent, with what it saw. Evidence files live on disk."""

    __tablename__ = "playtests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    game: Mapped[str] = mapped_column(String(80), index=True)
    url: Mapped[str] = mapped_column(String(1000), default="")
    mode: Mapped[str] = mapped_column(String(16), default="auto")  # auto (scripted bot) | manual (agent plays)
    persona: Mapped[str] = mapped_column(String(32), default="explorer")
    seed: Mapped[int] = mapped_column(Integer, default=0)
    seconds: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="running")  # running|finished|failed
    summary: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    replay_of: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ticket_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Agent(Base):
    """A member of staff. Hired agents come from the office; OFFICER and REPORTER are permanent.

    status: hiring (job description being written) | employed | on_leave | terminated.
    """

    __tablename__ = "agents"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    position: Mapped[str] = mapped_column(String(120))
    context: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), default="hiring", index=True)
    role: Mapped[str] = mapped_column(String(16), default="worker")  # officer|reporter|worker
    permanent: Mapped[bool] = mapped_column(Boolean, default=False)
    jd_short: Mapped[str] = mapped_column(Text, default="")
    jd_long: Mapped[str] = mapped_column(Text, default="")
    jd_error: Mapped[str] = mapped_column(Text, default="")
    instructions_version: Mapped[int] = mapped_column(Integer, default=0)  # 0 = not trained yet
    fruit: Mapped[str] = mapped_column(String(16), default="fig")
    limits: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # daily_budget_usd, max_cost_per_run_usd, max_turns_per_run
    board: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # x, y on the org board
    hired_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    terminated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AgentInstruction(Base):
    """One confirmed version of an agent's working instructions, produced by training."""

    __tablename__ = "agent_instructions"
    __table_args__ = (UniqueConstraint("agent_id", "version", name="uq_agent_instruction_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    version: Mapped[int] = mapped_column(Integer)
    summary: Mapped[str] = mapped_column(Text, default="")
    instructions_md: Mapped[str] = mapped_column(Text, default="")
    triggers: Mapped[list[Any]] = mapped_column(JSON, default=list)
    session_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TrainingSession(Base):
    """A round of training. Inputs collect until the admin asks for updated instructions, then confirms or discards."""

    __tablename__ = "training_sessions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(String(32), index=True)
    # open | synthesizing | proposed | confirmed | discarded | error
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)
    proposal: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # summary, instructions, triggers, questions, notes
    error: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TrainingInput(Base):
    """One thing the admin gave in a training session (or the agent's chat reply). Text is what the agent reads."""

    __tablename__ = "training_inputs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("training_sessions.id"), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # chat_admin|chat_agent|voice|text|file
    text: Mapped[str] = mapped_column(Text, default="")
    filename: Mapped[str] = mapped_column(String(255), default="")
    path: Mapped[str] = mapped_column(String(1000), default="")
    bytes: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="ok")  # ok|unsupported|error|pending
    note: Mapped[str] = mapped_column(Text, default="")
    author: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Relationship(Base):
    """A line on the org board. Output moves from from_agent (producer) to to_agent (receiver).

    behavior: copy (receiver gets the output to act on) | handoff (receiver continues the work) |
    approve (output is final only after the receiver approves it).
    """

    __tablename__ = "relationships"
    __table_args__ = (UniqueConstraint("from_agent", "to_agent", "behavior", name="uq_relationship"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    from_agent: Mapped[str] = mapped_column(String(32), index=True)
    to_agent: Mapped[str] = mapped_column(String(32), index=True)
    verb: Mapped[str] = mapped_column(String(60))
    behavior: Mapped[str] = mapped_column(String(16), default="copy")
    created_by: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


async def audit(session: AsyncSession, actor: str, action: str, target: str = "", **detail: Any) -> None:
    last = (await session.execute(select(AuditLog.hash).order_by(AuditLog.id.desc()).limit(1))).scalar()
    prev = last or ""
    body = json.dumps({"actor": actor, "action": action, "target": target, "detail": detail}, sort_keys=True, default=str)
    digest = hashlib.sha256((prev + body).encode()).hexdigest()
    session.add(AuditLog(actor=actor, action=action, target=target, detail=json.loads(body)["detail"], prev_hash=prev, hash=digest))


class Database:
    def __init__(self, url: str):
        if url.startswith("sqlite"):
            self.engine = create_async_engine(url, connect_args={"timeout": 30})
        else:
            # The database can be a long round trip away: keep enough warm connections that the worker, pollers and
            # several browser requests never queue for one, and never pay a reconnect on a busy minute.
            self.engine = create_async_engine(url, pool_size=10, max_overflow=20, pool_recycle=1800)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)

    async def create_all(self) -> None:
        """Bring the schema up to date (kept under this name for existing callers)."""
        await self.migrate()

    async def migrate(self) -> None:
        """Apply Alembic migrations. Safe to run on every start: it only does what is missing."""
        if self.engine.url.drivername.startswith("sqlite"):
            path = self.engine.url.database
            if path:
                from pathlib import Path

                Path(path).parent.mkdir(parents=True, exist_ok=True)
        async with self.engine.begin() as conn:
            await conn.run_sync(_upgrade)

    async def dispose(self) -> None:
        await self.engine.dispose()


MIGRATIONS = __import__("pathlib").Path(__file__).with_name("migrations")
BASELINE = "0001"
AFTER_BASELINE = {"users", "sessions", "connections", "signals", "incidents", "drafts", "playtests",  # created by 0002
                  "agents", "agent_instructions", "training_sessions", "training_inputs", "relationships"}  # by 0003


def _alembic_config(connection: Any) -> Any:
    from alembic.config import Config

    cfg = Config()
    cfg.set_main_option("script_location", str(MIGRATIONS))
    cfg.attributes["connection"] = connection
    return cfg


def _upgrade(connection: Any) -> None:
    from alembic import command
    from sqlalchemy import inspect

    cfg = _alembic_config(connection)
    tables = set(inspect(connection).get_table_names())
    if "tickets" in tables and "alembic_version" not in tables:
        # A database made before migrations existed: add any missing baseline tables, then mark it as baseline.
        # Tables that later migrations create are left to those migrations.
        Base.metadata.create_all(connection, tables=[t for t in Base.metadata.sorted_tables if t.name not in AFTER_BASELINE])
        command.stamp(cfg, BASELINE)
    command.upgrade(cfg, "head")


def schema_revision(connection: Any) -> str | None:
    from alembic.runtime.migration import MigrationContext

    return MigrationContext.configure(connection).get_current_revision()
