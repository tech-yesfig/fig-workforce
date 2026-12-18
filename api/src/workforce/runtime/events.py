"""In-process event bus. The office UI subscribes over a WebSocket and animates from these events.

For more than one API replica, swap this for Postgres LISTEN/NOTIFY or Redis pub/sub;
the event shapes stay the same.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any


class EventBus:
    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=1000)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(q)

    def publish(self, type_: str, **data: Any) -> None:
        event = {"type": type_, "ts": datetime.now(timezone.utc).isoformat(), **data}
        for q in list(self._subscribers):
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:  # slow client: drop it rather than block agents
                self._subscribers.discard(q)
