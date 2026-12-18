"""Agent definitions as the runtime sees them (AgentSpec).

Agents are hired, trained and organised in the office and stored in the database; staff.py turns
those rows into AgentSpecs. YAML files under agents/ are only used by the tests (fixtures).
Departments and office rooms come from config/office.yaml.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field, field_validator

TIERS = ["T0", "T1", "T2", "T3", "T4"]
Tier = Literal["T0", "T1", "T2", "T3", "T4"]


def tier_rank(t: str) -> int:
    return TIERS.index(t)


class ModelCfg(BaseModel):
    primary: str | None = None  # alias from config/models.yaml; None = default_model
    effort: Literal["low", "medium", "high"] | None = "low"
    max_tokens: int = 8000


class DataPolicy(BaseModel):
    # False = this agent may only run on self-hosted models (no data leaves YesFig infrastructure).
    allow_external_llm: bool = True
    data_classes: list[str] = Field(default_factory=lambda: ["I"])
    note: str = ""


class Limits(BaseModel):
    daily_budget_usd: float = 1.0
    max_cost_per_run_usd: float = 0.25
    max_turns_per_run: int = 12


class Trigger(BaseModel):
    cron: str
    title: str
    description: str = ""
    priority: Literal["low", "normal", "high", "urgent"] = "normal"


class Appearance(BaseModel):
    skin: str = "#e0ac69"
    hair: str = "#3b2a20"
    hair_style: Literal["short", "long", "bun", "spiky", "bald", "cap"] = "short"
    shirt: str = "#4a78c2"
    pants: str = "#2d3142"
    accessory: Literal["none", "glasses", "headset", "hardhat", "tie"] = "none"
    # Chibi fruit the office draws this agent as (YesFig mascot is the fig).
    fruit: Literal["fig", "apple", "orange", "pear", "lemon", "strawberry", "peach", "pineapple", "plum", "kiwi"] = "fig"


class Need(BaseModel):
    """Something this agent needs before it can really do its job: a connection of one of these
    types, or a capability of the office server. The office shows what is missing (readiness)."""

    connection: list[str] = Field(default_factory=list)  # any one of these connection types
    capability: Literal["", "chrome"] = ""
    why: str = ""
    optional: bool = False  # helps, but the agent can work without it


class EventTrigger(BaseModel):
    """Start work when a signal matches (set by training). Same fields as a playbook rule's `when`."""

    description: str = ""
    kind: list[str] = Field(default_factory=lambda: ["*"])  # signal kind globs, e.g. "email.*"
    type: list[str] = Field(default_factory=list)  # plugin (connection) types
    source: list[str] = Field(default_factory=list)  # plugin names (globs)
    min_severity: Literal["info", "notice", "warning", "critical"] = "info"
    where: dict[str, str] = Field(default_factory=dict)  # payload field -> regular expression

    @field_validator("kind", "type", "source", mode="before")
    @classmethod
    def _listify(cls, v: Any) -> Any:
        return [v] if isinstance(v, str) else v


class AgentSpec(BaseModel):
    id: str
    name: str
    title: str  # short label over the character, e.g. "QA Lead"
    department: str
    human_owner: str
    enabled: bool = True
    stage: Literal["draft", "eval", "shadow", "live_approval", "live"] = "live_approval"
    mission: str
    responsibilities: list[str] = Field(default_factory=list)
    guardrails: list[str] = Field(default_factory=list)
    model: ModelCfg = Field(default_factory=ModelCfg)
    data_policy: DataPolicy = Field(default_factory=DataPolicy)
    limits: Limits = Field(default_factory=Limits)
    autonomy_ceiling: Tier = "T1"
    delegates_to: list[str] = Field(default_factory=list)
    tools: list[str] = Field(default_factory=list)
    tool_tiers: dict[str, Tier] = Field(default_factory=dict)  # may only raise a tool's tier
    kb_namespaces: list[str] = Field(default_factory=lambda: ["company"])
    triggers: list[Trigger] = Field(default_factory=list)
    needs: list[Need] = Field(default_factory=list)
    appearance: Appearance = Field(default_factory=Appearance)
    # ---- hiring model (agents from the database; empty for the YAML test fixtures)
    role: Literal["officer", "reporter", "worker"] = "worker"
    status: Literal["hiring", "employed", "on_leave", "terminated"] = "employed"
    permanent: bool = False
    job_description: str = ""  # the long job description
    instructions: str = ""  # current confirmed training instructions (markdown)
    instructions_version: int = 0
    event_triggers: list[EventTrigger] = Field(default_factory=list)
    plugins: list[int] = Field(default_factory=list)  # connection ids this agent may use
    org_lines: list[str] = Field(default_factory=list)  # the org board, in sentences from this agent's side

    @field_validator("id")
    @classmethod
    def _id_format(cls, v: str) -> str:
        if not v.replace("-", "").isalnum() or len(v) > 32:
            raise ValueError("agent id must be alphanumeric with dashes, max 32 chars")
        return v


class Department(BaseModel):
    id: str
    label: str
    color: str = "#8899aa"


class OfficeConfig(BaseModel):
    company_name: str = "YesFig"
    departments: list[Department]
    # Agent that routes new requests ("front desk"). Requests filed without an assignee go to it.
    dispatcher: str | None = None


class Registry:
    def __init__(self, agents: dict[str, AgentSpec], office: OfficeConfig, legacy: bool = False):
        self.agents = agents
        self.office = office
        self.legacy = legacy  # True when agents come from YAML files (tests), not the database

    @classmethod
    def for_office(cls, agents_dir: Path, office_file: Path) -> "Registry":
        """YAML agents if the folder has any (tests); otherwise an empty registry the database fills (staff.reload)."""
        if any(agents_dir.glob("**/*.yaml")):
            return cls.load(agents_dir, office_file)
        return cls({}, OfficeConfig.model_validate(yaml.safe_load(office_file.read_text())))

    def replace(self, agents: dict[str, AgentSpec]) -> None:
        """Swap in a new set of agents in place: every holder of this registry sees the change."""
        self.agents.clear()
        self.agents.update(agents)

    @classmethod
    def load(cls, agents_dir: Path, office_file: Path) -> "Registry":
        office = OfficeConfig.model_validate(yaml.safe_load(office_file.read_text()))
        dept_ids = {d.id for d in office.departments}
        agents: dict[str, AgentSpec] = {}
        for path in sorted(agents_dir.glob("**/*.yaml")):
            spec = AgentSpec.model_validate(yaml.safe_load(path.read_text()))
            if spec.id in agents:
                raise ValueError(f"Duplicate agent id {spec.id} in {path}")
            if spec.department not in dept_ids:
                raise ValueError(f"{path}: unknown department '{spec.department}'")
            agents[spec.id] = spec
        for spec in agents.values():
            for target in spec.delegates_to:
                if target not in agents and target != "*":
                    raise ValueError(f"{spec.id} delegates to unknown agent {target}")
        if office.dispatcher and office.dispatcher not in agents:
            raise ValueError(f"office.yaml dispatcher '{office.dispatcher}' is not an agent")
        return cls(agents, office, legacy=True)

    @property
    def dispatcher(self) -> AgentSpec | None:
        return self.agents.get(self.office.dispatcher or "")

    def workers(self) -> list[AgentSpec]:
        """Agents that take routed work (everyone except the dispatcher and the reporter)."""
        return [a for a in self.agents.values() if a.id != self.office.dispatcher and a.role != "reporter"]

    def get(self, agent_id: str) -> AgentSpec:
        if agent_id not in self.agents:
            raise KeyError(agent_id)
        return self.agents[agent_id]
