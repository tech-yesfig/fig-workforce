"""Adapter for self-hosted open-weight models behind an OpenAI-compatible server.

Target: vLLM (or SGLang) running on YesFig's own DigitalOcean GPU Droplet, reachable only over
the private VPC. This adapter is never used for Claude; Claude goes through anthropic_provider.py.
"""

from __future__ import annotations

import json
import os
from typing import Any

import httpx
import openai

from .types import CompletionRequest, LLMResponse, ProviderError, ToolCall, Usage


class OpenAICompatibleProvider:
    def __init__(self, name: str, base_url: str, api_key: str | None, external: bool = False, timeout: float = 300.0,
                 http_client: httpx.AsyncClient | None = None, max_tokens_param: str = "max_tokens",
                 extra_params: dict[str, Any] | None = None, prompt_cache_key: bool = False):
        self.name = name
        # OpenAI routes requests with the same prompt_cache_key to the same cache. Off for servers that may not
        # know the field (vLLM caches shared prefixes by itself with --enable-prefix-caching).
        self.prompt_cache_key = prompt_cache_key
        # OpenAI's reasoning models take max_completion_tokens; vLLM takes max_tokens.
        self.max_tokens_param = max_tokens_param
        # Extra request fields per provider, e.g. {"reasoning_effort": "none"} for OpenAI tool calls.
        self.extra_params = dict(extra_params or {})
        self.external = external
        self.client = openai.AsyncOpenAI(base_url=base_url, api_key=api_key or "not-needed", timeout=timeout, max_retries=2,
                                         http_client=http_client)

    @staticmethod
    def _messages(system: str, transcript: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = [{"role": "system", "content": system}]
        for entry in transcript:
            role = entry["role"]
            if role == "user":
                out.append({"role": "user", "content": entry["text"]})
            elif role == "assistant":
                msg: dict[str, Any] = {"role": "assistant", "content": entry.get("text") or ""}
                if entry.get("tool_calls"):
                    msg["tool_calls"] = [
                        {"id": c["id"], "type": "function",
                         "function": {"name": c["name"], "arguments": json.dumps(c["input"])}}
                        for c in entry["tool_calls"]
                    ]
                out.append(msg)
            elif role == "tool_results":
                for r in entry["results"]:
                    content = r["content"] if not r.get("is_error") else f"ERROR: {r['content']}"
                    out.append({"role": "tool", "tool_call_id": r["tool_call_id"], "content": content})
        return out

    async def complete(self, model: str, req: CompletionRequest) -> LLMResponse:
        params: dict[str, Any] = {
            "model": model,
            "messages": self._messages(req.system, req.transcript),
            self.max_tokens_param: req.max_tokens,
            **self.extra_params,
        }
        if self.prompt_cache_key and req.cache_key:
            params["prompt_cache_key"] = req.cache_key
        if req.tools:
            params["tools"] = [
                {"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.input_schema}}
                for t in req.tools
            ]
            params["tool_choice"] = "auto"
        try:
            resp = await self.client.chat.completions.create(**params)
        except openai.APIConnectionError as e:
            raise ProviderError(f"Cannot reach model server '{self.name}'") from e
        except openai.APIStatusError as e:
            raise ProviderError(f"Model server '{self.name}' error {e.status_code}: {e.message}") from e

        choice = resp.choices[0]
        msg = choice.message
        calls: list[ToolCall] = []
        for tc in msg.tool_calls or []:
            try:
                args = json.loads(tc.function.arguments or "{}")
            except json.JSONDecodeError:
                args = {"__invalid_json__": tc.function.arguments}
            calls.append(ToolCall(id=tc.id, name=tc.function.name, input=args if isinstance(args, dict) else {"value": args}))
        finish = choice.finish_reason
        stop = "tool_use" if calls else ("max_tokens" if finish == "length" else "end")
        u = resp.usage
        cached = 0
        if u is not None and getattr(u, "prompt_tokens_details", None) is not None:
            cached = getattr(u.prompt_tokens_details, "cached_tokens", 0) or 0
        usage = Usage(
            input_tokens=(u.prompt_tokens if u else 0) - cached,
            output_tokens=u.completion_tokens if u else 0,
            cache_read_tokens=cached,
        )
        return LLMResponse(text=(msg.content or "").strip(), tool_calls=calls, stop=stop,  # type: ignore[arg-type]
                           usage=usage, provider=self.name, model=model)


def from_config(name: str, cfg: dict[str, Any]) -> OpenAICompatibleProvider:
    base_url = os.path.expandvars(cfg.get("base_url", ""))
    if not base_url or "$" in base_url:
        raise ProviderError(f"Provider '{name}' has no base_url (set it in config/models.yaml or the environment)")
    key = os.environ.get(cfg.get("api_key_env", ""), "") if cfg.get("api_key_env") else None
    return OpenAICompatibleProvider(name=name, base_url=base_url, api_key=key, external=bool(cfg.get("external", False)),
                                    timeout=float(cfg.get("timeout_seconds", 300)),
                                    max_tokens_param=str(cfg.get("max_tokens_param", "max_tokens")),
                                    extra_params=cfg.get("extra_params") or None,
                                    prompt_cache_key=bool(cfg.get("prompt_cache_key", False)))
