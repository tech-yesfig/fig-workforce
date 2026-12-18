"""Claude adapter, using the official Anthropic Python SDK (Messages API, manual tool loop).

The manual loop (not the SDK tool runner) is deliberate: the runtime must hold tool calls for
human approval, log every call and keep one loop that also drives self-hosted models.
"""

from __future__ import annotations

from typing import Any

import anthropic

from .types import CompletionRequest, LLMResponse, ProviderError, ToolCall, Usage


class AnthropicProvider:
    external = True
    # Replayed thinking blocks are only valid while the history before them is unchanged, so the runner does not
    # shorten old tool results for Claude (see runtime/context.py). Prompt caching still applies.
    trims_context = False

    def __init__(self, name: str = "anthropic", api_key: str | None = None, max_retries: int = 2):
        self.name = name
        # Zero-arg resolution reads ANTHROPIC_API_KEY (or an `ant auth login` profile).
        self.client = anthropic.AsyncAnthropic(api_key=api_key, max_retries=max_retries) if api_key else anthropic.AsyncAnthropic(max_retries=max_retries)

    def _messages(self, model: str, transcript: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for entry in transcript:
            role = entry["role"]
            if role == "user":
                out.append({"role": "user", "content": entry["text"]})
            elif role == "assistant":
                native = entry.get("native") or {}
                if native.get("provider") == "anthropic" and native.get("model") == model:
                    # Replay exactly what the model produced (thinking blocks included, unchanged).
                    out.append({"role": "assistant", "content": native["content"]})
                else:
                    blocks: list[dict[str, Any]] = []
                    if entry.get("text"):
                        blocks.append({"type": "text", "text": entry["text"]})
                    for call in entry.get("tool_calls", []):
                        blocks.append({"type": "tool_use", "id": call["id"], "name": call["name"], "input": call["input"]})
                    out.append({"role": "assistant", "content": blocks or [{"type": "text", "text": "(no output)"}]})
            elif role == "tool_results":
                # All results of one turn go back in a single user message.
                out.append(
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "tool_result",
                                "tool_use_id": r["tool_call_id"],
                                "content": r["content"],
                                "is_error": bool(r.get("is_error")),
                            }
                            for r in entry["results"]
                        ],
                    }
                )
        return out

    async def complete(self, model: str, req: CompletionRequest) -> LLMResponse:
        params: dict[str, Any] = {
            "model": model,
            "max_tokens": req.max_tokens,
            # Stable prefix (tools + system) first; auto-caching caches the last cacheable block.
            "system": [{"type": "text", "text": req.system}],
            "messages": self._messages(model, req.transcript),
            "cache_control": {"type": "ephemeral"},
        }
        if req.tools:
            params["tools"] = [
                {"name": t.name, "description": t.description, "input_schema": t.input_schema} for t in req.tools
            ]
        if req.effort:
            params["output_config"] = {"effort": req.effort}

        try:
            response = await self.client.messages.create(**params)
        except anthropic.BadRequestError as e:
            raise ProviderError(f"Claude rejected the request: {e.message}") from e
        except anthropic.AuthenticationError as e:
            raise ProviderError("Claude API key is missing or invalid (set ANTHROPIC_API_KEY)") from e
        except anthropic.PermissionDeniedError as e:
            raise ProviderError(f"Claude API key lacks permission: {e.message}") from e
        except anthropic.NotFoundError as e:
            raise ProviderError(f"Unknown Claude model '{model}'") from e
        except anthropic.RateLimitError as e:
            raise ProviderError("Claude rate limit still exceeded after SDK retries") from e
        except anthropic.APIStatusError as e:
            raise ProviderError(f"Claude API error {e.status_code}: {e.message}") from e
        except anthropic.APIConnectionError as e:
            raise ProviderError("Cannot reach the Claude API (network)") from e

        text_parts: list[str] = []
        calls: list[ToolCall] = []
        for block in response.content:
            if block.type == "text":
                text_parts.append(block.text)
            elif block.type == "tool_use":
                calls.append(ToolCall(id=block.id, name=block.name, input=dict(block.input or {})))

        stop_map = {"end_turn": "end", "tool_use": "tool_use", "max_tokens": "max_tokens", "refusal": "refusal",
                    "stop_sequence": "end", "pause_turn": "tool_use"}
        stop = stop_map.get(response.stop_reason or "end_turn", "end")
        if stop == "tool_use" and not calls:
            stop = "end"
        refusal_detail = ""
        if response.stop_reason == "refusal" and response.stop_details:
            refusal_detail = f"{response.stop_details.category}: {response.stop_details.explanation}"

        u = response.usage
        usage = Usage(
            input_tokens=u.input_tokens or 0,
            output_tokens=u.output_tokens or 0,
            cache_read_tokens=u.cache_read_input_tokens or 0,
            cache_write_tokens=u.cache_creation_input_tokens or 0,
        )
        return LLMResponse(
            text="\n".join(t for t in text_parts if t).strip(),
            tool_calls=calls,
            stop=stop,  # type: ignore[arg-type]
            usage=usage,
            provider=self.name,
            model=model,
            native={"provider": "anthropic", "model": model,
                    "content": [b.to_dict(mode="json") for b in response.content]},
            refusal_detail=refusal_detail,
        )
