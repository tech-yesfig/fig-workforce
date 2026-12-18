"""Wires the pieces together. Used by the API server, the CLI, the eval runner and tests."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select

from . import auth
from .brain import Brain
from .config import Settings
from .connections.service import ConnectionService
from .db import AgentState, Database
from .knowledge import index_directory
from .llm.router import ModelRouter
from .llm.types import LLMProvider
from .registry import Registry
from .runtime.events import EventBus
from .runtime.loop import AgentRunner
from .runtime.worker import Worker
from .staff import Staff


@dataclass
class Platform:
    settings: Settings
    db: Database
    registry: Registry
    router: ModelRouter
    bus: EventBus
    runner: AgentRunner
    worker: Worker
    brain: Brain
    connections: ConnectionService
    staff: Staff

    @classmethod
    def build(cls, settings: Settings, provider_overrides: dict[str, LLMProvider] | None = None) -> "Platform":
        db = Database(settings.database_url)
        registry = Registry.for_office(settings.agents_dir, settings.office_file)
        router = ModelRouter.from_file(settings.models_file, provider_overrides)
        bus = EventBus()
        runner = AgentRunner(db, registry, router, bus, settings)
        worker = Worker(db, registry, runner, bus, settings)
        brain = Brain(db, registry, router, bus, settings)
        brain.playbook  # load now so a mistake in playbooks.yaml shows at start
        connections = ConnectionService(db, bus, settings, brain)
        staff = Staff(db, registry, router, bus, settings)
        runner.brain = worker.brain = brain
        worker.connections = connections
        worker.staff = runner.staff = brain.staff = staff
        return cls(settings, db, registry, router, bus, runner, worker, brain, connections, staff)

    async def init(self) -> None:
        await self.db.create_all()
        await self.staff.bootstrap()  # hiring model: permanent staff and starter hires on first start
        await self.staff.reload()
        async with self.db.sessions() as s:
            for agent_id, spec in self.registry.agents.items():
                if await s.get(AgentState, agent_id) is None:
                    s.add(AgentState(agent_id=agent_id, enabled=spec.enabled))
            known = set(self.registry.agents)
            for state in (await s.execute(select(AgentState))).scalars():
                if state.agent_id not in known:
                    state.enabled = False  # spec removed from git: stop scheduling it
            await index_directory(s, self.settings.knowledge_dir)
            await s.commit()
        await auth.bootstrap_admin(self.db, self.settings)
        self.staff.start_pending()
