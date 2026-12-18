"""Training: the admin teaches an agent by chat, voice, text and files; the agent proposes new instructions.

Nothing changes until the admin confirms the proposal's summary. Each confirmation is a new instruction
version, so any earlier version can be restored.
"""

from __future__ import annotations

import html
import json
import logging
import os
import re
import zipfile
from pathlib import Path
from typing import TYPE_CHECKING, Any

from croniter import croniter
from sqlalchemy import select

from . import plugins
from .connections.catalog import TYPES
from .db import Agent, AgentInstruction, Connection, TrainingInput, TrainingSession, audit, utcnow
from .staff import COMPANY, RULES, parse_json

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from .staff import Staff

log = logging.getLogger("workforce.training")

MAX_FILES = 30
TEXT_EXT = {".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".yaml", ".yml", ".xml", ".log", ".ini", ".toml", ".rst"}
HTML_EXT = {".html", ".htm"}
AUDIO_EXT = {".mp3", ".m4a", ".wav", ".webm", ".ogg", ".oga", ".mp4", ".mpeg", ".mpga", ".flac"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".svg", ".bmp"}
STORE_CHARS = 400_000  # text kept per input
CHUNK = 40_000  # long inputs are condensed in pieces this size before synthesis
DIRECT_LIMIT = 90_000  # total characters sent to synthesis without condensing
TRIGGER_KEYS = {"description", "kind", "type", "source", "min_severity", "where", "cron", "title", "priority"}


def session_dict(t: TrainingSession, inputs: list[TrainingInput] | None = None) -> dict[str, Any]:
    d = {"id": t.id, "agent_id": t.agent_id, "status": t.status, "proposal": t.proposal or {}, "error": t.error,
         "created_by": t.created_by, "created_at": t.created_at.isoformat() if t.created_at else None,
         "decided_at": t.decided_at.isoformat() if t.decided_at else None}
    if inputs is not None:
        d["inputs"] = [input_dict(i) for i in inputs]
    return d


def input_dict(i: TrainingInput) -> dict[str, Any]:
    return {"id": i.id, "kind": i.kind, "text": i.text[:20000], "chars": len(i.text), "filename": i.filename, "bytes": i.bytes,
            "status": i.status, "note": i.note, "author": i.author, "created_at": i.created_at.isoformat() if i.created_at else None}


# ---------------------------------------------------------------- reading files


def _strip_xml(xml: str, para: str) -> str:
    xml = re.sub(para, "\n", xml)
    return html.unescape(re.sub(r"<[^>]+>", "", xml))


def _office_text(path: Path, ext: str) -> str:
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if ext == ".docx":
            return _strip_xml(z.read("word/document.xml").decode("utf-8", "replace"), r"</w:p>|<w:br/>|<w:tab/>")
        if ext == ".pptx":
            slides = sorted((n for n in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
                            key=lambda n: int(re.search(r"(\d+)", n.rsplit("/", 1)[1]).group(1)))  # type: ignore[union-attr]
            return "\n\n".join(f"[slide {i + 1}]\n" + _strip_xml(z.read(n).decode("utf-8", "replace"), r"</a:p>")
                               for i, n in enumerate(slides))
        # xlsx: shared strings plus inline values, sheet by sheet
        shared: list[str] = []
        if "xl/sharedStrings.xml" in names:
            xml = z.read("xl/sharedStrings.xml").decode("utf-8", "replace")
            shared = [html.unescape(re.sub(r"<[^>]+>", "", si)) for si in re.findall(r"<si>(.*?)</si>", xml, re.S)]
        out = []
        for n in sorted(x for x in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", x)):
            xml = z.read(n).decode("utf-8", "replace")
            rows = []
            for row in re.findall(r"<row[^>]*>(.*?)</row>", xml, re.S):
                cells = []
                for attrs, body in re.findall(r"<c([^>]*)>(.*?)</c>", row, re.S):
                    v = re.search(r"<v>(.*?)</v>", body, re.S) or re.search(r"<t[^>]*>(.*?)</t>", body, re.S)
                    if not v:
                        continue
                    val = html.unescape(v.group(1))
                    if 't="s"' in attrs and val.isdigit() and int(val) < len(shared):
                        val = shared[int(val)]
                    cells.append(val)
                if cells:
                    rows.append("\t".join(cells))
            out.append(f"[{n.rsplit('/', 1)[1]}]\n" + "\n".join(rows))
        return "\n\n".join(out)


def extract(path: Path, filename: str) -> tuple[str, str, str]:
    """(text, status, note) for a stored file. Audio is transcribed separately."""
    ext = Path(filename).suffix.lower()
    try:
        if ext in TEXT_EXT:
            return path.read_text("utf-8", "replace")[:STORE_CHARS], "ok", ""
        if ext in HTML_EXT:
            raw = path.read_text("utf-8", "replace")
            raw = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", raw)
            text = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?i)<(br|/p|/div|/li|/h\d)[^>]*>", "\n", raw)))
            return re.sub(r"[ \t]+", " ", text)[:STORE_CHARS], "ok", ""
        if ext in (".docx", ".pptx", ".xlsx"):
            return _office_text(path, ext)[:STORE_CHARS], "ok", ""
        if ext == ".pdf":
            try:
                from pypdf import PdfReader  # optional
            except ImportError:
                return "", "unsupported", "PDF files are kept but not read yet: the server needs the pypdf package."
            reader = PdfReader(str(path))
            return "\n\n".join((p.extract_text() or "") for p in reader.pages)[:STORE_CHARS], "ok", ""
        if ext in IMAGE_EXT:
            return "", "stored", "Images are kept with the training but not read."
        data = path.read_bytes()[:200_000]
        if data and data.count(b"\x00") == 0:
            text = data.decode("utf-8", "replace")
            if text.count("�") < len(text) / 50:
                return path.read_text("utf-8", "replace")[:STORE_CHARS], "ok", ""
        return "", "unsupported", f"{ext or 'This'} files cannot be read; describe what is in it as text instead."
    except (OSError, zipfile.BadZipFile, KeyError, ValueError) as e:
        return "", "error", f"Could not read the file: {type(e).__name__}"
    except Exception as e:  # noqa: BLE001  (pypdf raises its own errors)
        return "", "error", f"Could not read the file: {type(e).__name__}"


async def transcribe(staff: "Staff", path: Path, filename: str) -> tuple[str, str, str]:
    """Speech to text with OpenAI. Demo mode and missing keys say so instead."""
    if staff.settings.force_model == "demo":
        return "(Demo mode: voice is not transcribed. Type what you said as text.)", "unsupported", "Demo mode"
    key = os.environ.get("OPENAI_API_KEY", "")
    if not key:
        return "", "unsupported", "Voice needs OPENAI_API_KEY on the server for transcription."
    import openai

    try:
        client = openai.AsyncOpenAI(api_key=key, timeout=300, max_retries=1)
        with path.open("rb") as f:
            out = await client.audio.transcriptions.create(model=staff.settings.transcribe_model, file=(filename, f))
        return (getattr(out, "text", "") or "").strip()[:STORE_CHARS], "ok", ""
    except Exception as e:  # noqa: BLE001  (shown to the admin)
        log.warning("transcription failed: %s", e)
        return "", "error", f"Transcription failed: {type(e).__name__}"


# ---------------------------------------------------------------- triggers


def clean_triggers(raw: Any) -> tuple[list[dict[str, Any]], list[str]]:
    """Keep the triggers the office can run; say why the others were dropped."""
    keep: list[dict[str, Any]] = []
    notes: list[str] = []
    for t in raw if isinstance(raw, list) else []:
        if not isinstance(t, dict):
            continue
        t = {k: v for k, v in t.items() if k in TRIGGER_KEYS and v not in (None, "", [], {})}
        desc = str(t.get("description") or "").strip()[:300]
        if not desc:
            notes.append("A trigger without a description was dropped.")
            continue
        t["description"] = desc
        if t.get("cron"):
            if not croniter.is_valid(str(t["cron"])):
                notes.append(f"Trigger “{desc}” has a schedule the office cannot read ({t['cron']}); dropped.")
                continue
            keep.append({"description": desc, "cron": str(t["cron"]), "title": str(t.get("title") or desc)[:200]})
            continue
        kinds = t.get("kind") or ["*"]
        kinds = [str(k) for k in (kinds if isinstance(kinds, list) else [kinds])][:10]
        where: dict[str, Any] = t["where"] if isinstance(t.get("where"), dict) else {}
        bad = []
        for k, rx in list(where.items()):
            try:
                re.compile(str(rx))
            except re.error:
                bad.append(k)
        if bad:
            notes.append(f"Trigger “{desc}” has a pattern that does not work ({', '.join(bad)}); dropped.")
            continue
        if kinds == ["*"] and not where and not t.get("type") and not t.get("source"):
            notes.append(f"Trigger “{desc}” would match every signal; dropped.")
            continue
        clean: dict[str, Any] = {"description": desc, "kind": kinds}
        for key in ("type", "source"):
            if t.get(key):
                v = t[key]
                clean[key] = [str(x) for x in (v if isinstance(v, list) else [v])][:10]
        if where:
            clean["where"] = {str(k): str(v) for k, v in where.items()}
        if t.get("min_severity") in ("info", "notice", "warning", "high", "critical"):
            clean["min_severity"] = t["min_severity"]
        keep.append(clean)
    return keep, notes


def signal_catalog() -> str:
    lines = []
    for t in TYPES.values():
        if t.signals:
            lines.append(f"- {t.id} ({t.label}): {', '.join(t.signals)}")
    lines.append("- email.received payload fields: from (lower-case address), from_name, subject, sender_verified, intent")
    lines.append("- github.* payload fields include repo, title, author, labels, intent; every signal has kind, source "
                 "(the plugin's name), severity and title")
    return "\n".join(lines)


# ---------------------------------------------------------------- the service


class Training:
    def __init__(self, staff: "Staff"):
        self.staff = staff
        self.db, self.bus, self.settings = staff.db, staff.bus, staff.settings

    def folder(self, agent_id: str, session_id: int) -> Path:
        p = self.settings.training_dir / agent_id / str(session_id)
        p.mkdir(parents=True, exist_ok=True)
        return p

    async def open_session(self, s: "AsyncSession", who: str, agent_id: str) -> TrainingSession:
        a = await s.get(Agent, agent_id)
        if a is None or a.status in ("terminated", "hiring"):
            raise ValueError("Only working staff can be trained" if a else "No such agent")
        t = (await s.execute(select(TrainingSession).where(TrainingSession.agent_id == agent_id,
                                                          TrainingSession.status.in_(("open", "synthesizing", "proposed")))
                             .order_by(TrainingSession.id.desc()))).scalar()
        if t is None:
            t = TrainingSession(agent_id=agent_id, status="open", proposal={}, error="", created_by=who[:64])
            s.add(t)
            await s.flush()
            await audit(s, who, "training.open", f"agent:{agent_id}", training=t.id)
        return t

    async def editable(self, s: "AsyncSession", session_id: int) -> TrainingSession:
        t = await s.get(TrainingSession, session_id)
        if t is None:
            raise KeyError(session_id)
        if t.status == "synthesizing":
            raise ValueError("The agent is writing its instructions; wait for it to finish")
        if t.status not in ("open", "proposed"):
            raise ValueError("This training is closed; start a new one")
        if t.status == "proposed":  # new material after a proposal: it must be written again
            t.status = "open"
            t.proposal = {**(t.proposal or {}), "stale": True}
        return t

    async def add_input(self, s: "AsyncSession", t: TrainingSession, who: str, kind: str, text: str = "", **kw: Any) -> TrainingInput:
        i = TrainingInput(session_id=t.id, kind=kind, text=text[:STORE_CHARS], author=who[:64], status=kw.pop("status", "ok"), **kw)
        s.add(i)
        await s.flush()
        return i

    async def inputs(self, s: "AsyncSession", session_id: int) -> list[TrainingInput]:
        return list((await s.execute(select(TrainingInput).where(TrainingInput.session_id == session_id)
                                     .order_by(TrainingInput.id))).scalars())

    async def file_count(self, s: "AsyncSession", session_id: int) -> int:
        return sum(1 for i in await self.inputs(s, session_id) if i.kind == "file")

    # -- context the agent works from

    async def _identity(self, s: "AsyncSession", a: Agent) -> str:
        ins = (await s.execute(select(AgentInstruction).where(AgentInstruction.agent_id == a.id,
                                                              AgentInstruction.version == a.instructions_version))).scalar()
        conns = [c for c in (await s.execute(select(Connection))).scalars() if plugins.granted(c, a.id)]
        tools = sorted({tool for c in conns for tool in plugins.tools_of(c)})
        return (f"You are {a.name}, {a.position} in YesFig's AI workforce.\n{COMPANY}\n\nRules for every agent: {RULES}\n\n"
                f"## Your job description\n{a.jd_long or a.jd_short}\n\n"
                f"## Your current instructions (version {a.instructions_version})\n{ins.instructions_md if ins else '(none yet)'}\n\n"
                f"## Your current triggers\n{json.dumps(ins.triggers if ins else [], indent=1)}\n\n"
                f"## Plugins you can use\n" + ("\n".join(f"- {c.name} ({c.type})" for c in conns) or "- (none yet)") +
                f"\nTools from them: {', '.join(tools) or '(none)'}")

    def _transcript(self, items: list[TrainingInput]) -> str:
        out = []
        for i in items:
            label = {"chat_admin": "Admin (chat)", "chat_agent": "You (chat)", "voice": "Admin (voice message, transcribed)",
                     "text": "Admin (written)", "file": f"File “{i.filename}”"}.get(i.kind, i.kind)
            body = i.text if i.text else f"[{i.note or 'no readable text'}]"
            out.append(f"### {label}\n{body}")
        return "\n\n".join(out)

    async def reply(self, session_id: int, who: str, text: str) -> list[dict[str, Any]]:
        """The admin says something in the training chat; the agent answers to check its understanding."""
        async with self.db.sessions() as s:
            t = await self.editable(s, session_id)
            a = await s.get(Agent, t.agent_id)
            assert a is not None
            await self.add_input(s, t, who, "chat_admin", text)
            items = await self.inputs(s, t.id)
            system = (await self._identity(s, a) + "\n\nThe admin is training you. Answer in a few sentences: say what you "
                      "understood and how it changes your work, then ask the one most useful question about anything still "
                      "unclear (inputs, where they come from, outputs, format, who receives them, when to start). Do not "
                      "start doing the work now.")
            await s.commit()
        transcript = self._transcript(self._shorten(items, 60_000))
        try:
            answer = (await self.staff.ask(t.agent_id, system, f"Training so far:\n\n{transcript}", 1200)).strip()
        except Exception as e:  # noqa: BLE001  (the admin sees it)
            answer = f"(I could not answer: {type(e).__name__}.)"
        async with self.db.sessions() as s:
            t2 = await s.get(TrainingSession, session_id)
            assert t2 is not None
            out = await self.add_input(s, t2, t.agent_id, "chat_agent", answer or "(no answer)")
            await s.commit()
            return [input_dict(x) for x in (await self.inputs(s, session_id))[-2:]] if out else []

    def _shorten(self, items: list[TrainingInput], budget: int) -> list[TrainingInput]:
        """Keep the newest material whole within a character budget (chat replies only)."""
        total, keep = 0, []
        for i in reversed(items):
            total += len(i.text)
            if total > budget and keep:
                break
            keep.append(i)
        return list(reversed(keep))

    # -- synthesis

    def start_synthesis(self, session_id: int) -> None:
        self.staff.spawn(self.synthesize(session_id))

    async def _condense(self, agent_id: str, name: str, text: str) -> str:
        pieces = [text[i:i + CHUNK] for i in range(0, min(len(text), CHUNK * 12), CHUNK)]
        notes = []
        for n, piece in enumerate(pieces, 1):
            ask = (f"This is part {n} of {len(pieces)} of “{name}”, given to an AI agent as training material. Extract "
                   "everything that affects how the agent should do its job: facts, steps, rules, formats, inputs and "
                   "where they come from, outputs and who gets them, names, thresholds, examples. Keep exact values. "
                   "Bullets only, no commentary.")
            try:
                notes.append(await self.staff.ask(agent_id, "You condense training material without losing specifics.",
                                                  f"{ask}\n\n<material>\n{piece}\n</material>", 3000))
            except Exception as e:  # noqa: BLE001
                notes.append(f"[part {n} could not be condensed: {type(e).__name__}]")
        more = " (only the first part was read)" if len(text) > CHUNK * 12 else ""
        return f"[condensed from {len(text):,} characters{more}]\n" + "\n".join(notes)

    async def synthesize(self, session_id: int) -> None:
        async with self.db.sessions() as s:
            t = await s.get(TrainingSession, session_id)
            if t is None or t.status != "synthesizing":
                return
            a = await s.get(Agent, t.agent_id)
            assert a is not None
            items = await self.inputs(s, t.id)
            identity = await self._identity(s, a)
            agent_id, name = a.id, a.name
        error = ""
        proposal: dict[str, Any] = {}
        try:
            total = sum(len(i.text) for i in items)
            parts = []
            for i in items:
                if total > DIRECT_LIMIT and len(i.text) > CHUNK // 2:
                    i.text = await self._condense(agent_id, i.filename or i.kind, i.text)
                parts.append(i)
            system = identity + (
                "\n\nThe admin has been training you. Write your new instructions from everything above and the training "
                "below. Answer with one JSON object only, no prose around it:\n"
                '{"summary": "...", "instructions": "...", "triggers": [...], "questions": ["..."]}\n\n'
                "- instructions: the complete markdown instructions you will follow from now on (they replace the "
                "current ones, so keep what still holds). Be very specific. Sections: ## Purpose and scope, ## Inputs "
                "(what, and where each comes from: plugin, teammate, request), ## Workflow (numbered steps), ## Outputs "
                "(what, required format, where it goes and who receives it), ## Quality bar, ## Rules and boundaries, "
                "## When to escalate. Use only facts from the job description, current instructions and training.\n"
                "- summary: what changed, for the admin to confirm: 3 to 8 short bullets in markdown, plain words.\n"
                "- triggers: when you start work by yourself. Each is either an event trigger "
                '{"description": "...", "kind": ["signal.kind", ...], "type": ["plugin type"], "source": ["plugin name"], '
                '"where": {"payload_field": "regex"}, "min_severity": "info|notice|warning|high|critical"} or a schedule '
                '{"description": "...", "cron": "m h dom mon dow", "title": "..."}. Keep current triggers unless the '
                "training changes them. Example: only start on email from yesfig.com = "
                '{"description": "Email from a yesfig.com address", "kind": ["email.received"], "where": {"from": "@yesfig\\\\.com$"}}.\n'
                "- questions: anything still unclear that the admin should answer in a next training (may be empty).\n\n"
                f"Signals plugins can send (kind patterns may use *):\n{signal_catalog()}")
            prompt = f"Training material for {name}, in the order it was given:\n\n{self._transcript(parts)}"
            text = await self.staff.ask(agent_id, system, prompt, 8000)
            data = parse_json(text) or {}
            instructions = str(data.get("instructions") or "").strip()
            if not instructions:
                raise ValueError("The model did not return instructions")
            triggers, notes = clean_triggers(data.get("triggers"))
            summary = data.get("summary")
            if isinstance(summary, list):
                summary = "\n".join(f"- {x}" for x in summary)
            questions = [str(q) for q in (data.get("questions") or []) if str(q).strip()][:8]
            proposal = {"summary": str(summary or "").strip() or "Instructions rewritten from this training.",
                        "instructions": instructions[:60000], "triggers": triggers, "questions": questions, "notes": notes}
        except Exception as e:  # noqa: BLE001  (shown to the admin, who can try again)
            log.warning("training synthesis %s failed: %s", session_id, e)
            error = f"{type(e).__name__}: {e}"[:500]
        async with self.db.sessions() as s:
            t = await s.get(TrainingSession, session_id)
            if t is None or t.status != "synthesizing":
                return
            t.status, t.error = ("open", error) if error else ("proposed", "")
            if not error:
                t.proposal = proposal
            await s.commit()
        self.bus.publish("staff.updated", agent_id=agent_id, training_id=session_id)

    async def confirm(self, s: "AsyncSession", who: str, session_id: int, edits: dict[str, Any]) -> AgentInstruction:
        t = await s.get(TrainingSession, session_id)
        if t is None:
            raise KeyError(session_id)
        if t.status != "proposed" or not (t.proposal or {}).get("instructions"):
            raise ValueError("There is no proposal to confirm")
        a = await s.get(Agent, t.agent_id)
        if a is None or a.status == "terminated":
            raise ValueError("This agent no longer works here")
        p = dict(t.proposal)
        if edits.get("instructions"):
            p["instructions"] = str(edits["instructions"])[:60000]
        if edits.get("triggers") is not None:
            p["triggers"], extra = clean_triggers(edits["triggers"])
            p["notes"] = [*p.get("notes", []), *extra]
        version = a.instructions_version + 1
        latest = (await s.execute(select(AgentInstruction.version).where(AgentInstruction.agent_id == a.id)
                                  .order_by(AgentInstruction.version.desc()))).scalar()
        version = max(version, (latest or 0) + 1)
        ins = AgentInstruction(agent_id=a.id, version=version, summary=p.get("summary", ""), instructions_md=p["instructions"],
                               triggers=p.get("triggers", []), session_id=t.id, created_by=who[:64])
        s.add(ins)
        a.instructions_version = version
        t.status, t.proposal, t.decided_at = "confirmed", p, utcnow()
        await audit(s, who, "training.confirm", f"agent:{a.id}", training=t.id, version=version)
        return ins

    async def restore(self, s: "AsyncSession", who: str, agent_id: str, version: int) -> AgentInstruction:
        a = await s.get(Agent, agent_id)
        old = (await s.execute(select(AgentInstruction).where(AgentInstruction.agent_id == agent_id,
                                                              AgentInstruction.version == version))).scalar()
        if a is None or old is None:
            raise KeyError(version)
        latest = (await s.execute(select(AgentInstruction.version).where(AgentInstruction.agent_id == agent_id)
                                  .order_by(AgentInstruction.version.desc()))).scalar() or 0
        ins = AgentInstruction(agent_id=agent_id, version=latest + 1, summary=f"Restored version {version}.",
                               instructions_md=old.instructions_md, triggers=old.triggers, created_by=who[:64])
        s.add(ins)
        a.instructions_version = latest + 1
        await audit(s, who, "training.restore", f"agent:{agent_id}", version=version, new_version=latest + 1)
        return ins
