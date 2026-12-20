from collections import defaultdict
from typing import Any, Dict, Set
from fastapi import WebSocket


class ConnectionManager:
    """Manages WebSocket subscriptions by channel (e.g. order:{id}, partner:{id}, recovery)."""

    def __init__(self) -> None:
        self._channels: Dict[str, Set[WebSocket]] = defaultdict(set)

    async def connect(self, channel: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._channels[channel].add(websocket)

    def disconnect(self, channel: str, websocket: WebSocket) -> None:
        if channel in self._channels:
            self._channels[channel].discard(websocket)
            if not self._channels[channel]:
                del self._channels[channel]

    async def broadcast(self, channel: str, message: Dict[str, Any]) -> None:
        sockets = list(self._channels.get(channel, ()))
        for ws in sockets:
            try:
                await ws.send_json(message)
            except Exception:
                self.disconnect(channel, ws)


ws_manager = ConnectionManager()
