"""HTTP routes for the hiring model: staff, plugin access, the org board, the dashboard and training."""

from __future__ import annotations

import re
from urllib.parse import unquote
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from .auth import Identity
from .config import Settings
from .connections.service import connection_dict
from .db import Agent, AgentInstruction, Connection, Relationship, Run, TrainingInput, TrainingSession, audit
from .platform import Platform
from .relations import BEHAVIORS
from .reporter import BRIEF_PROMPT, REPORTER, clock_times, briefing_slots, dashboard
from .staff import OFFICER, agent_dict
from .training import AUDIO_EXT, MAX_FILES, Training, extract, input_dict, session_dict, transcribe


class HireIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    position: str = Field(min_length=2, max_length=120)
    context: str = Field(default="", max_length=20000)
    fruit: str = Field(default="", max_length=16)


class StaffPatch(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    position: str | None = Field(default=None, max_length=120)
    limits: dict[str, float | int | None] | None = None
    board: dict[str, float] | None = None


class StatusIn(BaseModel):
    status: Literal["on_leave", "employed", "terminated"]
    confirm_name: str = Field(default="", max_length=80)  # terminating asks for the agent's name


class PluginsIn(BaseModel):
    plugins: list[int] = Field(default_factory=list, max_length=200)


class AccessIn(BaseModel):
    agents: list[str] = Field(default_factory=list, max_length=200)


class RelationshipIn(BaseModel):
    from_agent: str = Field(min_length=1, max_length=32)
    to_agent: str = Field(min_length=1, max_length=32)
    verb: str = Field(min_length=2, max_length=60)
    behavior: Literal["copy", "handoff", "approve"] = "copy"


class RelationshipPatch(BaseModel):
    verb: str | None = Field(default=None, min_length=2, max_length=60)
    behavior: Literal["copy", "handoff", "approve"] | None = None


class TextIn(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)


class ConfirmIn(BaseModel):
    instructions: str | None = Field(default=None, max_length=60000)
    triggers: list[dict[str, Any]] | None = None


def rel_dict(r: Relationship) -> dict[str, Any]:
    return {"id": r.id, "from_agent": r.from_agent, "to_agent": r.to_agent, "verb": r.verb, "behavior": r.behavior,
            "created_by": r.created_by, "created_at": r.created_at.isoformat() if r.created_at else None}


def ins_dict(i: AgentInstruction, full: bool = False) -> dict[str, Any]:
    d = {"version": i.version, "summary": i.summary, "triggers": i.triggers, "session_id": i.session_id,
         "created_by": i.created_by, "created_at": i.created_at.isoformat() if i.created_at else None}
    if full:
        d["instructions"] = i.instructions_md
    return d


def _safe_name(name: str) -> str:
    base = Path(name.replace("\\", "/")).name.strip() or "file"
    return re.sub(r"[^A-Za-z0-9._ -]+", "_", base)[:120]


def register(app: FastAPI, plat: Platform, settings: Settings, auth: Callable[..., Any]) -> None:
    staff = plat.staff
    training = Training(staff)
    plat.training = training  # type: ignore[attr-defined]

    def people_only(who: Identity = Depends(auth)) -> Identity:
        if who.kind == "token":
            raise HTTPException(403, "Sign in as a person to do this")
        return who

    def hiring_model() -> None:
        if not staff.active:
            raise HTTPException(409, "This office runs fixed agents from YAML files; hiring is off")

    async def _agent(s: Any, agent_id: str) -> Agent:
        a = await s.get(Agent, agent_id)
        if a is None:
            raise HTTPException(404, "No such agent")
        return a

    # ------------------------------------------------------------------ staff

    @app.get("/api/staff")
    async def list_staff(include_terminated: bool = False, _: Identity = Depends(auth)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            q = select(Agent).order_by(Agent.permanent.desc(), Agent.created_at)
            if not include_terminated:
                q = q.where(Agent.status != "terminated")
            rows = (await s.execute(q)).scalars().all()
        return {"staff": [agent_dict(a, plat.registry.agents.get(a.id)) for a in rows]}

    @app.get("/api/staff/{agent_id}")
    async def get_staff(agent_id: str, _: Identity = Depends(auth)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            a = await _agent(s, agent_id)
            versions = (await s.execute(select(AgentInstruction).where(AgentInstruction.agent_id == agent_id)
                                        .order_by(AgentInstruction.version.desc()))).scalars().all()
            rels = (await s.execute(select(Relationship).where((Relationship.from_agent == agent_id)
                                                               | (Relationship.to_agent == agent_id)))).scalars().all()
            conns = (await s.execute(select(Connection).order_by(Connection.id))).scalars().all()
            current = next((v for v in versions if v.version == a.instructions_version), None)
            return {**agent_dict(a, plat.registry.agents.get(a.id)),
                    "instructions": current.instructions_md if current else "",
                    "versions": [ins_dict(v) for v in versions], "relationships": [rel_dict(r) for r in rels],
                    "plugin_choices": [{"id": c.id, "name": c.name, "type": c.type, "status": c.status if c.enabled else "paused",
                                        "granted": agent_id in (c.agents or []) or "*" in (c.agents or [])} for c in conns]}

    @app.post("/api/staff/hire")
    async def hire(body: HireIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            try:
                a = await staff.hire(s, who, body.name, body.position, body.context, body.fruit)
            except ValueError as e:
                raise HTTPException(400, str(e)) from e
            await s.commit()
            out = agent_dict(a)
        staff.start_job_description(out["id"])
        plat.bus.publish("staff.changed")
        return out

    @app.post("/api/staff/{agent_id}/job-description")
    async def retry_jd(agent_id: str, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            a = await _agent(s, agent_id)
            if a.status != "hiring":
                raise HTTPException(400, f"{a.name} already has a job description")
            await audit(s, who, "staff.retry_jd", f"agent:{a.id}")
            await s.commit()
        staff.start_job_description(agent_id)
        return {"ok": True}

    @app.patch("/api/staff/{agent_id}")
    async def edit_staff(agent_id: str, body: StaffPatch, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            try:
                a = await staff.update(s, who, agent_id, name=body.name, position=body.position, limits=body.limits, board=body.board)
            except KeyError as e:
                raise HTTPException(404, "No such agent") from e
            except (ValueError, TypeError) as e:
                raise HTTPException(400, str(e)) from e
            await s.commit()
        if body.name is not None or body.position is not None or body.limits is not None:
            staff.reload_soon()
        async with plat.db.sessions() as s:
            return agent_dict(await _agent(s, agent_id), plat.registry.agents.get(agent_id))

    @app.post("/api/staff/{agent_id}/status")
    async def set_status(agent_id: str, body: StatusIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            a = await _agent(s, agent_id)
            if body.status == "terminated" and body.confirm_name.strip().lower() != a.name.lower():
                raise HTTPException(400, f"Type {a.name}'s name to confirm the termination")
            try:
                await staff.set_status(s, who, agent_id, body.status)
            except ValueError as e:
                raise HTTPException(400, str(e)) from e
            if body.status == "terminated":  # stop what they were doing
                for run in (await s.execute(select(Run).where(Run.agent_id == agent_id,
                                                              Run.status.in_(("queued", "awaiting_approval"))))).scalars():
                    run.status = "cancelled"
            await s.commit()
        staff.reload_soon()
        async with plat.db.sessions() as s:
            return agent_dict(await _agent(s, agent_id), plat.registry.agents.get(agent_id))

    @app.put("/api/staff/{agent_id}/plugins")
    async def set_agent_plugins(agent_id: str, body: PluginsIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            a = await _agent(s, agent_id)
            if a.status == "terminated":
                raise HTTPException(400, f"{a.name} was terminated")
            want = set(body.plugins)
            for c in (await s.execute(select(Connection))).scalars():
                have = list(c.agents or [])
                if "*" in have:  # an old "everyone" grant becomes an explicit list before it changes
                    have = [x for x in plat.registry.agents if x not in (OFFICER, REPORTER)]
                if c.id in want and agent_id not in have:
                    c.agents = [*have, agent_id]
                elif c.id not in want and agent_id in have:
                    c.agents = [x for x in have if x != agent_id]
            await audit(s, who, "staff.plugins", f"agent:{agent_id}", plugins=sorted(want))
            await s.commit()
        staff.reload_soon()
        return {"ok": True, "plugins": sorted(want)}

    @app.put("/api/connections/{conn_id}/access")
    async def set_plugin_access(conn_id: int, body: AccessIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            c = await s.get(Connection, conn_id)
            if c is None:
                raise HTTPException(404, "No such plugin")
            known = set(plat.registry.agents)
            c.agents = [a for a in dict.fromkeys(body.agents) if a in known or a == "*"]
            await audit(s, who, "connection.access", f"connection:{c.id}", agents=c.agents)
            await s.commit()
            out = connection_dict(c)
        staff.reload_soon()
        plat.bus.publish("connection.updated", connection=out)
        return out

    @app.get("/api/staff/{agent_id}/instructions/{version}")
    async def get_version(agent_id: str, version: int, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            v = (await s.execute(select(AgentInstruction).where(AgentInstruction.agent_id == agent_id,
                                                                AgentInstruction.version == version))).scalar()
            if v is None:
                raise HTTPException(404, "No such version")
            return ins_dict(v, full=True)

    @app.post("/api/staff/{agent_id}/instructions/{version}/restore")
    async def restore_version(agent_id: str, version: int, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            try:
                ins = await training.restore(s, who, agent_id, version)
            except KeyError as e:
                raise HTTPException(404, "No such version") from e
            await s.commit()
            out = ins_dict(ins)
        staff.reload_soon()
        return out

    # ------------------------------------------------------------------ org board

    @app.get("/api/relationships")
    async def list_relationships(_: Identity = Depends(auth)) -> list[dict[str, Any]]:
        async with plat.db.sessions() as s:
            return [rel_dict(r) for r in (await s.execute(select(Relationship).order_by(Relationship.id))).scalars()]

    @app.post("/api/relationships")
    async def add_relationship(body: RelationshipIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        if body.from_agent == body.to_agent:
            raise HTTPException(400, "A line needs two different agents")
        async with plat.db.sessions() as s:
            for aid in (body.from_agent, body.to_agent):
                a = await _agent(s, aid)
                if a.status == "terminated":
                    raise HTTPException(400, f"{a.name} was terminated")
                if a.status == "hiring":
                    raise HTTPException(400, f"{a.name} is still being hired")
            dup = (await s.execute(select(Relationship).where(Relationship.from_agent == body.from_agent,
                                                              Relationship.to_agent == body.to_agent,
                                                              Relationship.behavior == body.behavior))).scalar()
            if dup:
                raise HTTPException(400, "That line is already on the board")
            r = Relationship(from_agent=body.from_agent, to_agent=body.to_agent, verb=" ".join(body.verb.split()).lower(),
                             behavior=body.behavior, created_by=who[:64])
            s.add(r)
            await s.flush()
            await audit(s, who, "relationship.add", f"relationship:{r.id}", **{k: v for k, v in rel_dict(r).items() if k != "created_at"})
            await s.commit()
            out = rel_dict(r)
        staff.reload_soon()
        return out

    @app.patch("/api/relationships/{rel_id}")
    async def edit_relationship(rel_id: int, body: RelationshipPatch, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            r = await s.get(Relationship, rel_id)
            if r is None:
                raise HTTPException(404, "No such line")
            if body.verb is not None:
                r.verb = " ".join(body.verb.split()).lower()
            if body.behavior is not None and body.behavior in BEHAVIORS:
                r.behavior = body.behavior
            await audit(s, who, "relationship.edit", f"relationship:{r.id}", verb=r.verb, behavior=r.behavior)
            await s.commit()
            out = rel_dict(r)
        staff.reload_soon()
        return out

    @app.delete("/api/relationships/{rel_id}")
    async def remove_relationship(rel_id: int, who: Identity = Depends(people_only)) -> dict[str, bool]:
        async with plat.db.sessions() as s:
            r = await s.get(Relationship, rel_id)
            if r is None:
                raise HTTPException(404, "No such line")
            await audit(s, who, "relationship.delete", f"relationship:{r.id}", from_agent=r.from_agent, to_agent=r.to_agent)
            await s.delete(r)
            await s.commit()
        staff.reload_soon()
        return {"ok": True}

    # ------------------------------------------------------------------ dashboard

    @app.get("/api/dashboard")
    async def get_dashboard(_: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            data = await dashboard(s, plat.registry, settings)
            busy = (await s.execute(select(Run.id).where(Run.agent_id == REPORTER, Run.kind == "briefing",
                                                         Run.status.in_(("queued", "running"))))).first()
        _, nxt = briefing_slots(settings)
        return {**data, "briefing_running": bool(busy),
                "briefing_schedule": {"times": [f"{h:02d}:{m:02d}" for h, m in clock_times(settings.briefing_times)],
                                      "timezone": settings.briefing_timezone, "next_at": nxt.isoformat() if nxt else None}}

    @app.post("/api/dashboard/brief")
    async def brief_now(who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            busy = (await s.execute(select(Run.id).where(Run.agent_id == REPORTER, Run.kind == "briefing",
                                                         Run.status.in_(("queued", "running", "awaiting_approval"))))).first()
            if busy:
                return {"ok": True, "run_id": busy[0]}
            run = Run(agent_id=REPORTER, kind="briefing", transcript=[{"role": "user", "text": BRIEF_PROMPT}])
            s.add(run)
            await audit(s, who, "briefing.request", "agent:REPORTER")
            await s.flush()
            run_id = run.id
            await s.commit()
        plat.bus.publish("run.updated", run_id=run_id, agent_id=REPORTER, status="queued", cost_usd=0)
        return {"ok": True, "run_id": run_id}

    # ------------------------------------------------------------------ training

    async def _session_out(s: Any, t: TrainingSession) -> dict[str, Any]:
        return session_dict(t, await training.inputs(s, t.id))

    @app.get("/api/staff/{agent_id}/training")
    async def list_training(agent_id: str, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            rows = (await s.execute(select(TrainingSession).where(TrainingSession.agent_id == agent_id)
                                    .order_by(TrainingSession.id.desc()).limit(30))).scalars().all()
            current = next((t for t in rows if t.status in ("open", "synthesizing", "proposed")), None)
            return {"current": await _session_out(s, current) if current else None,
                    "history": [session_dict(t) for t in rows if t is not current]}

    @app.post("/api/staff/{agent_id}/training")
    async def start_training(agent_id: str, who: Identity = Depends(people_only)) -> dict[str, Any]:
        hiring_model()
        async with plat.db.sessions() as s:
            try:
                t = await training.open_session(s, who, agent_id)
            except ValueError as e:
                raise HTTPException(400, str(e)) from e
            await s.commit()
            return await _session_out(s, t)

    async def _editable(s: Any, sid: int) -> TrainingSession:
        try:
            return await training.editable(s, sid)
        except KeyError as e:
            raise HTTPException(404, "No such training") from e
        except ValueError as e:
            raise HTTPException(409, str(e)) from e

    @app.get("/api/training/{sid}")
    async def get_training(sid: int, _: Identity = Depends(auth)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await s.get(TrainingSession, sid)
            if t is None:
                raise HTTPException(404, "No such training")
            return await _session_out(s, t)

    @app.post("/api/training/{sid}/text")
    async def add_text(sid: int, body: TextIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await _editable(s, sid)
            i = await training.add_input(s, t, who, "text", body.text)
            await s.commit()
            return input_dict(i)

    @app.post("/api/training/{sid}/chat")
    async def chat(sid: int, body: TextIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        if len(body.text) > 20000:
            raise HTTPException(400, "Keep chat messages under 20,000 characters; use Text for long material")
        try:
            return {"messages": await training.reply(sid, who, body.text)}
        except KeyError as e:
            raise HTTPException(404, "No such training") from e
        except ValueError as e:
            raise HTTPException(409, str(e)) from e

    async def _receive(request: Request, sid: int, who: str, kind: str) -> dict[str, Any]:
        name = _safe_name(unquote(request.headers.get("x-filename") or "") or ("voice-message.webm" if kind == "voice" else "file"))
        async with plat.db.sessions() as s:
            t = await _editable(s, sid)
            if kind == "file" and await training.file_count(s, sid) >= MAX_FILES:
                raise HTTPException(400, f"A training takes at most {MAX_FILES} files")
            i = await training.add_input(s, t, who, kind, "", filename=name, status="pending")
            folder = training.folder(t.agent_id, t.id)
            await s.commit()
            iid = i.id
        path = folder / f"{iid}-{name}"
        size = 0
        try:
            with path.open("wb") as f:  # streamed: no size limit, nothing held in memory
                async for chunk in request.stream():
                    size += len(chunk)
                    f.write(chunk)
        except Exception:
            path.unlink(missing_ok=True)
            async with plat.db.sessions() as s:
                bad = await s.get(TrainingInput, iid)
                if bad is not None:
                    await s.delete(bad)
                    await s.commit()
            raise
        if size == 0:
            path.unlink(missing_ok=True)
            async with plat.db.sessions() as s:
                bad = await s.get(TrainingInput, iid)
                if bad is not None:
                    await s.delete(bad)
                    await s.commit()
            raise HTTPException(400, "The upload was empty")
        if kind == "voice" or Path(name).suffix.lower() in AUDIO_EXT:
            text, status, note = await transcribe(staff, path, name)
        else:
            text, status, note = extract(path, name)
        async with plat.db.sessions() as s:
            i2 = await s.get(TrainingInput, iid)
            assert i2 is not None
            i2.text, i2.status, i2.note, i2.bytes, i2.path = text, status, note, size, str(path)
            await audit(s, who, f"training.{kind}", f"training:{sid}", filename=name, bytes=size)
            await s.commit()
            return input_dict(i2)

    @app.post("/api/training/{sid}/voice")
    async def add_voice(sid: int, request: Request, who: Identity = Depends(people_only)) -> dict[str, Any]:
        return await _receive(request, sid, who, "voice")

    @app.post("/api/training/{sid}/files")
    async def add_file(sid: int, request: Request, who: Identity = Depends(people_only)) -> dict[str, Any]:
        return await _receive(request, sid, who, "file")

    @app.delete("/api/training/{sid}/inputs/{iid}")
    async def remove_input(sid: int, iid: int, who: Identity = Depends(people_only)) -> dict[str, bool]:
        async with plat.db.sessions() as s:
            await _editable(s, sid)
            i = await s.get(TrainingInput, iid)
            if i is None or i.session_id != sid:
                raise HTTPException(404, "No such input")
            if i.path:
                Path(i.path).unlink(missing_ok=True)
            await s.delete(i)
            await audit(s, who, "training.remove_input", f"training:{sid}", input=iid)
            await s.commit()
        return {"ok": True}

    @app.post("/api/training/{sid}/synthesize")
    async def synthesize(sid: int, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await _editable(s, sid)
            if not [i for i in await training.inputs(s, sid) if i.text.strip() and i.kind != "chat_agent"]:
                raise HTTPException(400, "Add something to learn from first: a chat message, voice, text or a readable file")
            t.status, t.error = "synthesizing", ""
            await audit(s, who, "training.synthesize", f"training:{sid}")
            await s.commit()
            out = await _session_out(s, t)
        training.start_synthesis(sid)
        return out

    @app.post("/api/training/{sid}/confirm")
    async def confirm(sid: int, body: ConfirmIn, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            try:
                ins = await training.confirm(s, who, sid, body.model_dump(exclude_none=True))
            except KeyError as e:
                raise HTTPException(404, "No such training") from e
            except ValueError as e:
                raise HTTPException(409, str(e)) from e
            await s.commit()
            out = ins_dict(ins)
        staff.reload_soon()
        return out

    @app.post("/api/training/{sid}/discard")
    async def discard(sid: int, who: Identity = Depends(people_only)) -> dict[str, Any]:
        async with plat.db.sessions() as s:
            t = await s.get(TrainingSession, sid)
            if t is None:
                raise HTTPException(404, "No such training")
            if t.status in ("confirmed", "discarded"):
                raise HTTPException(409, "This training is already closed")
            t.status = "discarded"
            await audit(s, who, "training.discard", f"training:{sid}")
            await s.commit()
            return session_dict(t)
