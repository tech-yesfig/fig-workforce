"""Context management: keep what an agent sends to the model small during long runs.

Every model call resends the whole run so far (the model remembers nothing between calls), so a web page or
crawl an agent read at step 2 is paid for again at steps 3, 4, 5... `compact` shortens tool results the agent
has already worked past, and leaves the stored transcript (shown in the office and kept for audit) untouched.

It is built to keep the provider's prompt cache working. The cache only helps while the start of each request
stays byte-for-byte the same, so results are not trimmed one by one as they age (that would change the start of
every request). Instead, results pile up until the untrimmed part passes a budget; then everything before the
newest result is trimmed at once. The trimmed part then never changes again, so the cache is broken once per
budget's worth of new results, not on every step.
"""

from __future__ import annotations

from typing import Any

BUDGET_CHARS = 24_000  # about 6,000 tokens of tool results kept in full before trimming
KEEP_CHARS = 400  # what a trimmed result keeps from its start


def _size(entry: dict[str, Any]) -> int:
    return sum(len(str(r.get("content", ""))) for r in entry.get("results", []))


def boundary(transcript: list[dict[str, Any]], budget: int = BUDGET_CHARS) -> int:
    """Index before which tool results are trimmed. Depends only on the transcript so far and never moves back
    as the run grows, so each trimmed result looks the same in every later request."""
    cut = 0
    tail = 0
    seen = 0
    for i, entry in enumerate(transcript):
        if entry.get("role") != "tool_results":
            continue
        size = _size(entry)
        tail += size
        if tail > budget and seen:
            cut, tail = i, size  # trim everything before this result; it starts the new untrimmed part
        seen += 1
    return cut


def _trim(text: str, keep: int) -> str:
    if len(text) <= keep + 200:
        return text
    return (f"{text[:keep].rstrip()}\n[Trimmed to save tokens: {len(text) - keep} more characters of this result were "
            "shown earlier in this task. Call the tool again if you need them.]")


def compact(transcript: list[dict[str, Any]], budget: int = BUDGET_CHARS, keep: int = KEEP_CHARS) -> list[dict[str, Any]]:
    """The transcript to send: tool results before the boundary shortened, everything else as it is."""
    cut = boundary(transcript, budget)
    if not cut:
        return transcript
    out = []
    for i, entry in enumerate(transcript):
        if i < cut and entry.get("role") == "tool_results":
            entry = {**entry, "results": [{**r, "content": _trim(str(r.get("content", "")), keep)} for r in entry.get("results", [])]}
        out.append(entry)
    return out
