from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.websocket import ws_manager
from app.models.entities import Order

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/orders/{order_id}")
async def order_updates_ws(websocket: WebSocket, order_id: str):
    channel = f"order:{order_id}"
    await ws_manager.connect(channel, websocket)
    try:
        async with AsyncSessionLocal() as db:
            order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
            if order is not None:
                await websocket.send_json(
                    {
                        "type": "ORDER_SNAPSHOT",
                        "order_id": order.id,
                        "status": order.status,
                        "eta_at": order.eta_at.isoformat() if order.eta_at else None,
                        "handover_at": order.handover_at.isoformat() if order.handover_at else None,
                    }
                )
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "PONG"})
    except WebSocketDisconnect:
        ws_manager.disconnect(channel, websocket)
    except Exception:
        ws_manager.disconnect(channel, websocket)
