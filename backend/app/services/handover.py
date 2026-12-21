import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import sign_handover_payload, verify_handover_signature
from app.core.websocket import ws_manager
from app.models.entities import HandoverToken, Incident, Order, OrderEvent, PickupPoint, User


def _generate_otp() -> str:
    return f"{secrets.randbelow(900000) + 100000}"


async def issue_handover_token(
    db: AsyncSession,
    order: Order,
    now: Optional[datetime] = None,
    force_rotate: bool = False,
) -> HandoverToken:
    """Issues or returns an active short-lived (60s) signed QR + 6-digit OTP token tied to order & pickup point."""
    settings = get_settings()
    now = now or datetime.now(timezone.utc)

    if not force_rotate:
        existing_res = await db.execute(
            select(HandoverToken)
            .where(
                HandoverToken.order_id == order.id,
                HandoverToken.is_used.is_(False),
                HandoverToken.expires_at > now,
            )
            .order_by(HandoverToken.created_at.desc())
        )
        existing = existing_res.scalars().first()
        if existing is not None:
            return existing

    # Invalidate older unused tokens for clean rotation
    prev_res = await db.execute(
        select(HandoverToken).where(HandoverToken.order_id == order.id, HandoverToken.is_used.is_(False))
    )
    for prev in prev_res.scalars().all():
        prev.expires_at = now

    otp = _generate_otp()
    expires_at = now + timedelta(seconds=settings.HANDOVER_TOKEN_TTL_SECONDS)
    payload_dict = {
        "order_id": order.id,
        "order_number": order.order_number,
        "pickup_point_id": order.pickup_point_id,
        "otp_code": otp,
        "exp": int(expires_at.timestamp()),
        "nonce": secrets.token_hex(6),
    }
    signature = sign_handover_payload(payload_dict)
    qr_envelope = json.dumps({"payload": payload_dict, "sig": signature}, separators=(",", ":"))

    token = HandoverToken(
        order_id=order.id,
        pickup_point_id=order.pickup_point_id,
        otp_code=otp,
        qr_signature=signature,
        payload_json=qr_envelope,
        expires_at=expires_at,
        is_used=False,
    )
    db.add(token)
    await db.commit()
    await db.refresh(token)
    return token


async def verify_handover_token(
    db: AsyncSession,
    actor_user: User,
    otp_code: Optional[str] = None,
    qr_payload: Optional[str] = None,
    order_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Validates short-lived signed QR payload or 6-digit OTP, enforces single-use and expiry,
    marks order COLLECTED, records handover timestamp and Break Time Recovered.
    """
    now = now or datetime.now(timezone.utc)
    token: Optional[HandoverToken] = None

    if qr_payload:
        try:
            parsed = json.loads(qr_payload)
            payload_dict = parsed["payload"]
            sig = parsed["sig"]
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed QR token payload.") from exc

        if not verify_handover_signature(payload_dict, sig):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid QR token signature.")

        stmt = select(HandoverToken).where(
            HandoverToken.order_id == payload_dict.get("order_id"),
            HandoverToken.qr_signature == sig,
        ).with_for_update()
        token = (await db.execute(stmt)).scalar_one_or_none()
    elif otp_code:
        clean_otp = otp_code.strip()
        stmt = select(HandoverToken).where(HandoverToken.otp_code == clean_otp)
        if order_id:
            stmt = stmt.where(HandoverToken.order_id == order_id)
        stmt = stmt.order_by(HandoverToken.created_at.desc()).with_for_update()
        token = (await db.execute(stmt)).scalars().first()
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide either qr_payload or otp_code.")

    if token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Handover token not found.")

    if token.is_used:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Handover token already used (single-use).")

    tok_exp = token.expires_at if token.expires_at.tzinfo else token.expires_at.replace(tzinfo=timezone.utc)
    if tok_exp <= now:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Handover token expired. Ask the student to show the newly rotated QR/OTP.",
        )

    order_res = await db.execute(select(Order).where(Order.id == token.order_id).with_for_update())
    order = order_res.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order associated with token not found.")

    if order.status in ("FAILED", "REFUNDED", "COLLECTED"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Order cannot be handed over in status {order.status}.",
        )

    pickup_point = (
        await db.execute(select(PickupPoint).where(PickupPoint.id == order.pickup_point_id))
    ).scalar_one_or_none()
    student = (await db.execute(select(User).where(User.id == order.user_id))).scalar_one_or_none()

    prev_status = order.status
    token.is_used = True
    token.used_at = now

    walk_minutes = pickup_point.walk_minutes if pickup_point else 3
    handover_minutes = 2
    actual_minutes = walk_minutes + handover_minutes
    recovered = max(0, order.baseline_minutes - actual_minutes)

    order.status = "COLLECTED"
    order.handover_at = now
    order.actual_minutes = actual_minutes
    order.break_time_recovered_minutes = recovered

    db.add(
        OrderEvent(
            order_id=order.id,
            from_status=prev_status,
            to_status="COLLECTED",
            actor_role=actor_user.role,
            actor_id=actor_user.id,
            note=f"Verified handover at {pickup_point.name if pickup_point else 'Campus Gate'}. Break time recovered: {recovered} min.",
        )
    )
    await db.commit()
    await db.refresh(order)

    await ws_manager.broadcast(
        f"order:{order.id}",
        {
            "type": "ORDER_UPDATED",
            "order_id": order.id,
            "status": order.status,
            "handover_at": order.handover_at.isoformat() if order.handover_at else None,
            "break_time_recovered_minutes": order.break_time_recovered_minutes,
        },
    )

    return {
        "verified": True,
        "order_id": order.id,
        "order_number": order.order_number,
        "student_name": student.full_name if student else "Student",
        "pickup_point_name": pickup_point.name if pickup_point else "Gate",
        "handover_at": order.handover_at,
        "break_time_recovered_minutes": recovered,
        "status": order.status,
    }


async def fail_handover_and_refund(
    db: AsyncSession,
    order_id: str,
    actor_user: User,
    reason: str,
    trigger_refund: bool = True,
) -> Order:
    order_res = await db.execute(select(Order).where(Order.id == order_id).with_for_update())
    order = order_res.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    if order.status in ("COLLECTED", "REFUNDED"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot mark handover failed when order is {order.status}.",
        )

    prev_status = order.status
    order.status = "FAILED"
    order.failure_reason = reason

    db.add(
        OrderEvent(
            order_id=order.id,
            from_status=prev_status,
            to_status="FAILED",
            actor_role=actor_user.role,
            actor_id=actor_user.id,
            note=f"Handover failed: {reason}",
        )
    )

    if trigger_refund:
        order.status = "REFUNDED"
        db.add(
            OrderEvent(
                order_id=order.id,
                from_status="FAILED",
                to_status="REFUNDED",
                actor_role="SYSTEM",
                actor_id=actor_user.id,
                note=f"Automated refund triggered for failed handover: {reason}",
            )
        )

    db.add(
        Incident(
            campus_id=order.campus_id,
            slot_id=order.slot_id,
            order_id=order.id,
            incident_type="HANDOVER_FAILED",
            severity="WARN",
            message=f"Order {order.order_number} failed handover: {reason}. Refund {'triggered' if trigger_refund else 'pending'}.",
            resolution_status="RESOLVED" if trigger_refund else "OPEN",
            metadata_json=json.dumps({"reason": reason, "refunded": trigger_refund}),
        )
    )

    await db.commit()
    await db.refresh(order)

    await ws_manager.broadcast(
        f"order:{order.id}",
        {
            "type": "ORDER_UPDATED",
            "order_id": order.id,
            "status": order.status,
            "failure_reason": order.failure_reason,
        },
    )
    return order
