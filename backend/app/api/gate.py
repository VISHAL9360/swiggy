from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.core.websocket import ws_manager
from app.models.entities import HandoverToken, Order, OrderEvent, OrderItem, PickupPoint, Restaurant, Slot, User
from app.schemas.api import GateFailRequest, GateVerifyRequest
from app.services.handover import fail_handover_and_refund, issue_handover_token, verify_handover_token

router = APIRouter(prefix="/api/v1/gate", tags=["gate"])


@router.get("/queue")
async def get_gate_queue(
    current_user: User = Depends(require_roles("GATE_STAFF", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    pp_stmt = select(PickupPoint)
    if current_user.campus_id:
        pp_stmt = pp_stmt.where(PickupPoint.campus_id == current_user.campus_id)
    pickup_points = list((await db.execute(pp_stmt.order_by(PickupPoint.mode.asc()))).scalars().all())
    pp_map = {p.id: p for p in pickup_points}
    rest_map = {r.id: r for r in (await db.execute(select(Restaurant))).scalars().all()}

    active_orders = list(
        (
            await db.execute(
                select(Order)
                .where(Order.status.in_(["STAGED", "READY", "PREPARING", "ACKED", "PLACED"]))
                .order_by(Order.created_at.desc())
                .limit(40)
            )
        )
        .scalars()
        .all()
    )
    recent_done = list(
        (
            await db.execute(
                select(Order)
                .where(Order.status.in_(["COLLECTED", "FAILED", "REFUNDED"]))
                .order_by(Order.updated_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )

    async def serialize_gate_order(o: Order) -> Dict[str, Any]:
        stu = (await db.execute(select(User).where(User.id == o.user_id))).scalar_one_or_none()
        slot = (await db.execute(select(Slot).where(Slot.id == o.slot_id))).scalar_one_or_none()
        items = list((await db.execute(select(OrderItem).where(OrderItem.order_id == o.id))).scalars().all())
        pp = pp_map.get(o.pickup_point_id)
        rest = rest_map.get(o.restaurant_id)
        token = (
            await db.execute(
                select(HandoverToken)
                .where(
                    HandoverToken.order_id == o.id,
                    HandoverToken.is_used.is_(False),
                    HandoverToken.expires_at > now,
                )
                .order_by(HandoverToken.created_at.desc())
            )
        ).scalars().first()
        return {
            "id": o.id,
            "order_number": o.order_number,
            "student_name": stu.full_name if stu else "Student",
            "restaurant_name": rest.name if rest else "Restaurant",
            "pickup_point_id": o.pickup_point_id,
            "pickup_point_name": pp.name if pp else "Main Gate Bay A",
            "operating_mode": o.operating_mode,
            "status": o.status,
            "total_amount": float(o.total_amount),
            "target_handover_at": slot.target_handover_at.isoformat() if slot else None,
            "handover_at": o.handover_at.isoformat() if o.handover_at else None,
            "break_time_recovered_minutes": o.break_time_recovered_minutes,
            "failure_reason": o.failure_reason,
            "has_active_token": token is not None,
            "active_token_expires_in": max(
                0,
                int(
                    (
                        (token.expires_at if token.expires_at.tzinfo else token.expires_at.replace(tzinfo=timezone.utc))
                        - now
                    ).total_seconds()
                ),
            )
            if token
            else 0,
            "items": [{"name": it.item_name, "quantity": it.quantity} for it in items],
        }

    return {
        "pickup_points": [
            {
                "id": p.id,
                "name": p.name,
                "code": p.code,
                "mode": p.mode,
                "instructions": p.instructions,
            }
            for p in pickup_points
        ],
        "active_orders": [await serialize_gate_order(o) for o in active_orders],
        "recent_orders": [await serialize_gate_order(o) for o in recent_done],
    }


@router.post("/orders/{order_id}/stage")
async def stage_order_at_gate(
    order_id: str,
    current_user: User = Depends(require_roles("GATE_STAFF", "ADMIN", "RESTAURANT")),
    db: AsyncSession = Depends(get_db),
):
    order = (await db.execute(select(Order).where(Order.id == order_id).with_for_update())).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status in ("COLLECTED", "FAILED", "REFUNDED"):
        raise HTTPException(status_code=409, detail=f"Cannot stage order in {order.status} state.")

    prev = order.status
    order.status = "STAGED"
    db.add(
        OrderEvent(
            order_id=order.id,
            from_status=prev,
            to_status="STAGED",
            actor_role=current_user.role,
            actor_id=current_user.id,
            note="Order verified at campus staging rack and ready for student QR/OTP handover.",
        )
    )
    await db.commit()
    await db.refresh(order)

    await issue_handover_token(db, order)
    await ws_manager.broadcast(
        f"order:{order.id}",
        {"type": "ORDER_UPDATED", "order_id": order.id, "status": "STAGED"},
    )
    return {"order_id": order.id, "status": "STAGED"}


@router.post("/verify")
async def verify_gate_handover(
    payload: GateVerifyRequest,
    current_user: User = Depends(require_roles("GATE_STAFF", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    return await verify_handover_token(
        db=db,
        actor_user=current_user,
        otp_code=payload.otp_code,
        qr_payload=payload.qr_payload,
        order_id=payload.order_id,
    )


@router.post("/fail")
async def mark_gate_handover_failed(
    payload: GateFailRequest,
    current_user: User = Depends(require_roles("GATE_STAFF", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    order = await fail_handover_and_refund(
        db=db,
        order_id=payload.order_id,
        actor_user=current_user,
        reason=payload.reason,
        trigger_refund=payload.trigger_refund,
    )
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "status": order.status,
        "failure_reason": order.failure_reason,
    }
