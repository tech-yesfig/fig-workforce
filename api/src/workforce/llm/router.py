"""Model routing from config/models.yaml: alias -> provider + model id + price.

Switching an agent from Claude to the self-hosted model is a change to the agent's
`model.primary` alias (or to the alias definition itself). Data-policy checks live here too:
an agent marked `allow_external_llm: false` can never be routed to an external provider.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

from .types import LLMProvider, ProviderError, Usage


@dataclass
class ModelRoute:
    alias: str
    provider: LLMProvider
    model: str
    price_per_mtok: dict[str, float]  # input, output, cache_read, cache_write (USD per 1M tokens)
    max_tokens: int

    def cost(self, usage: Usage) -> float:
        p = self.price_per_mtok
        return (
            usage.input_tokens * p.get("input", 0)
            + usage.output_tokens * p.get("output", 0)
            + usage.cache_read_tokens * p.get("cache_read", p.get("input", 0))
            + usage.cache_write_tokens * p.get("cache_write", p.get("input", 0))
        ) / 1_000_000


class ModelRouter:
    def __init__(self, config: dict[str, Any], overrides: dict[str, LLMProvider] | None = None):
        self.config = config
        self._providers: dict[str, LLMProvider] = dict(overrides or {})
        self.default_alias: str = os.environ.get("WORKFORCE_DEFAULT_MODEL") or config.get("default_model", "")

    @classmethod
    def from_file(cls, path: Path, overrides: dict[str, LLMProvider] | None = None) -> "ModelRouter":
        return cls(yaml.safe_load(path.read_text()) or {}, overrides)

    def _provider(self, name: str) -> LLMProvider:
        if name in self._providers:
            return self._providers[name]
        cfg = (self.config.get("providers") or {}).get(name)
        if cfg is None:
            raise ProviderError(f"Unknown provider '{name}' in config/models.yaml")
        kind = cfg.get("kind")
        if kind == "anthropic":
            from .anthropic_provider import AnthropicProvider

            provider: LLMProvider = AnthropicProvider(name=name)
        elif kind == "openai_compatible":
            from .openai_compat_provider import from_config

            provider = from_config(name, cfg)
        elif kind == "scripted":
            from .scripted_provider import ScriptedProvider, demo_script

            provider = ScriptedProvider(default=demo_script, name=name, delay=float(cfg.get("delay_seconds", 0)))
        else:
            raise ProviderError(f"Provider '{name}' has unknown kind '{kind}'")
        self._providers[name] = provider
        return provider

    def route(self, alias: str | None, allow_external: bool = True) -> ModelRoute:
        alias = alias or self.default_alias
        models = self.config.get("models") or {}
        if alias not in models:
            raise ProviderError(f"Unknown model alias '{alias}' in config/models.yaml")
        m = models[alias]
        provider = self._provider(m["provider"])
        if provider.external and not allow_external:
            raise ProviderError(
                f"Data policy blocks model '{alias}': this agent may only use self-hosted models"
            )
        return ModelRoute(alias=alias, provider=provider, model=m["model"], price_per_mtok=m.get("price", {}),
                          max_tokens=int(m.get("max_tokens", 16000)))
