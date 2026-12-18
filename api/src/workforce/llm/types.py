"""Provider-neutral types.

Agents never talk to a vendor SDK directly. The runtime keeps a canonical transcript and each
provider adapter converts it to its own wire format. That is what lets an agent move from
Claude Haiku to a self-hosted model on DigitalOcean by changing one line in config/models.yaml.

Canonical transcript entries (JSON-serialisable, stored in runs.transcript):
  {"role": "user", "text": "..."}
  {"role": "assistant", "text": "...", "tool_calls": [{"id", "name", "input"}],
   "native": {"provider": "anthropic", "model": "...", "content": [...]}}   # optional, for exact replay
  {"role": "tool_results", "results": [{"tool_call_id", "content", "is_error"}]}
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

StopReason = Literal["end", "tool_use", "max_tokens", "refusal"]


@dataclass
class ToolSpec:
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass
class ToolCall:
    id: str
    name: str
    input: dict[str, Any]


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0


@dataclass
class LLMResponse:
    text: str
    tool_calls: list[ToolCall]
    stop: StopReason
    usage: Usage
    provider: str
    model: str
    native: dict[str, Any] | None = None  # provider-native assistant content for exact replay
    refusal_detail: str = ""


@dataclass
class CompletionRequest:
    system: str
    transcript: list[dict[str, Any]]
    tools: list[ToolSpec] = field(default_factory=list)
    max_tokens: int = 16000
    effort: str | None = None  # low|medium|high (providers that do not support it ignore it)
    # Groups requests that share a start (one agent's instructions and tools) so the provider's prompt cache
    # finds them. Providers that do not support it ignore it.
    cache_key: str | None = None


class LLMProvider(Protocol):
    name: str
    external: bool  # True when data leaves YesFig infrastructure

    async def complete(self, model: str, req: CompletionRequest) -> LLMResponse: ...


class ProviderError(RuntimeError):
    """A provider failed in a way the run cannot recover from by itself."""
