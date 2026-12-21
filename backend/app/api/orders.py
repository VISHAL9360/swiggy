import json
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.swiggy_mcp import McpTimeoutOrAmbiguousError, get_swiggy_mcp_client
from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.websocket import ws_manager
from app.models.entities import (
    Campus,
    Hold,
    Incident,
    Order,
    OrderEvent,
    OrderItem,
    PickupPoint,
    Restaurant,
    Slot,
    User,
)
from app.schemas.api import DelayRecoveryChoiceRequest, OrderCreateRequest, OrderOut
from app.services.handover import issue_handover_token
from app.services.recovery import resolve_operating_mode

router = APIRouter(prefix="/api/v1/orders", tags=["orders"])


async def _serialize_order(db: AsyncSession, order: Order) -> OrderOut:
    rest = (await db.execute(select(Restaurant).where(Restaurant.id == order.restaurant_id))).scalar_one_or_none()
    pp = (await db.execute(select(PickupPoint).where(PickupPoint.id == order.pickup_point_id))).scalar_one_or_none()
    slot = (await db.execute(select(Slot).where(Slot.id == order.slot_id))).scalar_one_or_none()
    student = (await db.execute(select(User).where(User.id == order.user_id))).scalar_one_or_none()

    items_res = await db.execute(select(OrderItem).where(OrderItem.order_id == order.id))
    events_res = await db.execute(
        select(OrderEvent).where(OrderEvent.order_id == order.id).order_by(OrderEvent.created_at.asc())
    )

    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        user_id=order.user_id,
        student_name=student.full_name if student else None,
        campus_id=order.campus_id,
        restaurant_id=order.restaurant_id,
        restaurant_name=rest.name if rest else None,
        slot_id=order.slot_id,
        pickup_point_id=order.pickup_point_id,
        pickup_point_name=pp.name if pp else None,
        pickup_point_instructions=pp.instructions if pp else None,
        idempotency_key=order.idempotency_key,
        status=order.status,
        subtotal=float(order.subtotal),
        delivery_fee=float(order.delivery_fee),
        platform_fee=float(order.platform_fee),
        discount=float(order.discount),
        total_amount=float(order.total_amount),
        consent_accepted=order.consent_accepted,
        mcp_mode=order.mcp_mode,
        external_mcp_order_id=order.external_mcp_order_id,
        operating_mode=order.operating_mode,
        order_classification=getattr(order, "order_classification", "NET_NEW"),
        eta_at=order.eta_at,
        target_handover_at=slot.target_handover_at if slot else None,
        handover_at=order.handover_at,
        baseline_minutes=order.baseline_minutes,
        actual_minutes=order.actual_minutes,
        break_time_recovered_minutes=order.break_time_recovered_minutes,
        failure_reason=order.failure_reason,
        delay_recovery_choice=order.delay_recovery_choice,
        slot_status=slot.status if slot else None,
        created_at=order.created_at,
        updated_at=order.updated_at,
        items=[
            {
                "id": it.id,
                "menu_item_id": it.menu_item_id,
                "item_name": it.item_name,
                "quantity": it.quantity,
                "unit_price": float(it.unit_price),
                "total_price": float(it.total_price),
            }
            for it in items_res.scalars().all()
        ],
        events=[
            {
                "id": ev.id,
                "from_status": ev.from_status,
                "to_status": ev.to_status,
                "actor_role": ev.actor_role,
                "note": ev.note,
                "created_at": ev.created_at,
            }
            for ev in events_res.scalars().all()
        ],
    )


@router.post("", response_model=OrderOut)
async def place_order(
    payload: OrderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    now = datetime.now(timezone.utc)

    # 1. Idempotency protection: never double-place!
    existing = (
        await db.execute(select(Order).where(Order.idempotency_key == payload.idempotency_key))
    ).scalar_one_or_none()
    if existing is not None:
        if existing.user_id != current_user.id and current_user.role != "ADMIN":
            raise HTTPException(status_code=403, detail="Idempotency key belongs to another user.")
        return await _serialize_order(db, existing)

    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit student consent is required before individual checkout.",
        )

    # 2. Lock Hold & Slot inside transaction
    hold = (
        await db.execute(
            select(Hold)
            .where(Hold.id == payload.hold_id, Hold.user_id == current_user.id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if hold is None:
        raise HTTPException(status_code=404, detail="Slot hold not found.")

    slot = (
        await db.execute(select(Slot).where(Slot.id == hold.slot_id).with_for_update())
    ).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Break slot not found.")

    if hold.status == "ACTIVE" and (
        hold.expires_at if hold.expires_at.tzinfo else hold.expires_at.replace(tzinfo=timezone.utc)
    ) <= now:
        hold.status = "EXPIRED"
        slot.held_count = max(0, slot.held_count - 1)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Your 2-minute slot hold expired. Capacity was released; please re-acquire a hold.",
        )

    if hold.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Hold cannot be converted because its status is {hold.status}.",
        )

    if slot.status not in ("OPEN", "CLOSING"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Slot is currently {slot.status} and cannot accept orders.",
        )

    campus = (await db.execute(select(Campus).where(Campus.id == slot.campus_id))).scalar_one()
    pp_id = payload.pickup_point_id or current_user.preferred_pickup_point_id or slot.pickup_point_id
    pp = (await db.execute(select(PickupPoint).where(PickupPoint.id == pp_id))).scalar_one_or_none()
    if pp is None:
        pp = (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))).scalars().first()

    mode_info = resolve_operating_mode(campus, pp)
    if mode_info["mode"] == "D":
        raise HTTPException(status_code=409, detail="Ordering is paused (Mode D) for this campus/slot.")

    # Auto-fallback to Mode B pickup point if campus gate is restricted and student selected Mode A point
    if mode_info["mode"] == "B" and pp and pp.mode == "A":
        ext_pp = (
            await db.execute(
                select(PickupPoint).where(
                    PickupPoint.campus_id == campus.id,
                    PickupPoint.mode == "B",
                    PickupPoint.is_active.is_(True),
                )
            )
        ).scalars().first()
        if ext_pp is not None:
            pp = ext_pp

    items_list = json.loads(hold.items_json or "[]")
    subtotal = Decimal(hold.subtotal).quantize(Decimal("0.01"))

    mcp = get_swiggy_mcp_client()
    cart_quote = await mcp.build_cart(current_user.id, slot.restaurant_id, items_list)
    coupon_quote = await mcp.apply_coupon(float(subtotal), payload.coupon_code)

    delivery_fee = Decimal(str(cart_quote["delivery_fee"])).quantize(Decimal("0.01"))
    platform_fee = Decimal(str(cart_quote["platform_fee"])).quantize(Decimal("0.01"))
    discount = Decimal(str(coupon_quote["discount"])).quantize(Decimal("0.01"))
    total_amount = max(Decimal("0.00"), subtotal + delivery_fee + platform_fee - discount).quantize(Decimal("0.01"))

    order_number = f"BB-{now.strftime('%m%d')}-{secrets.token_hex(2).upper()}"
    walk_mins = pp.walk_minutes if pp else 3

    # Convert hold -> confirmed slot occupancy atomically before downstream call
    hold.status = "CONVERTED"
    slot.held_count = max(0, slot.held_count - 1)
    slot.confirmed_count += 1
    if slot.first_order_at is None:
        slot.first_order_at = now
        slot.ack_deadline_at = now + timedelta(seconds=settings.ACK_TIMEOUT_SECONDS)

    try:
        mcp_res = await mcp.checkout(
            idempotency_key=payload.idempotency_key,
            user_id=current_user.id,
            restaurant_id=slot.restaurant_id,
            items=items_list,
            payable_total=float(total_amount),
            consent=payload.consent_accepted,
            simulate_timeout=payload.simulate_mcp_timeout,
        )
        order_status = mcp_res.status
        ext_order_id = mcp_res.external_order_id
        mcp_label = mcp_res.adapter_label
        failure_reason = None
        event_note = f"Order placed via Swiggy Food MCP ({ext_order_id})."
    except McpTimeoutOrAmbiguousError as exc:
        order_status = "UNKNOWN"
        ext_order_id = None
        mcp_label = mcp.adapter_label
        failure_reason = str(exc)
        event_note = "Ambiguous MCP checkout timeout; marked UNKNOWN for safe history reconciliation."

    order = Order(
        order_number=order_number,
        user_id=current_user.id,
        campus_id=campus.id,
        restaurant_id=slot.restaurant_id,
        slot_id=slot.id,
        hold_id=hold.id,
        pickup_point_id=pp.id if pp else slot.pickup_point_id,
        idempotency_key=payload.idempotency_key,
        status=order_status,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        platform_fee=platform_fee,
        discount=discount,
        total_amount=total_amount,
        consent_accepted=payload.consent_accepted,
        mcp_mode=mcp_label,
        external_mcp_order_id=ext_order_id,
        operating_mode=mode_info["mode"],
        eta_at=slot.target_handover_at - timedelta(minutes=2),
        baseline_minutes=campus.baseline_break_minutes,
        actual_minutes=walk_mins + 2,
        break_time_recovered_minutes=0,
        failure_reason=failure_reason,
    )
    db.add(order)
    await db.flush()

    for item in items_list:
        db.add(
            OrderItem(
                order_id=order.id,
                menu_item_id=item["menu_item_id"],
                item_name=item["name"],
                quantity=int(item["quantity"]),
                unit_price=Decimal(str(item["unit_price"])),
                total_price=Decimal(str(item["total_price"])),
            )
        )

    db.add(
        OrderEvent(
            order_id=order.id,
            from_status="HELD",
            to_status=order_status,
            actor_role=current_user.role,
            actor_id=current_user.id,
            note=event_note,
        )
    )

    if order_status == "UNKNOWN":
        db.add(
            Incident(
                campus_id=campus.id,
                slot_id=slot.id,
                order_id=order.id,
                incident_type="ORDER_UNKNOWN_RECONCILED",
                severity="WARN",
                message=f"Order {order_number} entered UNKNOWN state after MCP timeout; queued for history reconciliation.",
                resolution_status="OPEN",
                metadata_json=json.dumps({"idempotency_key": payload.idempotency_key}),
            )
        )

    await db.commit()
    await db.refresh(order)

    if order_status == "PLACED":
        await issue_handover_token(db, order, now=now)

    await ws_manager.broadcast(
        f"order:{order.id}",
        {"type": "ORDER_UPDATED", "order_id": order.id, "status": order.status},
    )
    await ws_manager.broadcast(
        f"partner:{order.restaurant_id}",
        {"type": "NEW_ORDER", "order_id": order.id, "slot_id": order.slot_id, "order_number": order.order_number},
    )

    return await _serialize_order(db, order)


@router.get("", response_model=Dict[str, Any])
async def list_my_orders(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Order)
    if current_user.role == "STUDENT":
        stmt = stmt.where(Order.user_id == current_user.id)
    stmt = stmt.order_by(Order.created_at.desc()).limit(50)

    orders = list((await db.execute(stmt)).scalars().all())
    serialized: List[OrderOut] = []
    daily_map: Dict[str, Dict[str, Any]] = {}
    total_recovered = 0
    collected_count = 0

    for o in orders:
        serialized.append(await _serialize_order(db, o))
        if o.status == "COLLECTED":
            collected_count += 1
            total_recovered += o.break_time_recovered_minutes
            day_key = o.created_at.date().isoformat()
            if day_key not in daily_map:
                daily_map[day_key] = {
                    "date": day_key,
                    "recovered_minutes": 0,
                    "baseline_minutes": 0,
                    "actual_minutes": 0,
                    "orders": 0,
                }
            daily_map[day_key]["recovered_minutes"] += o.break_time_recovered_minutes
            daily_map[day_key]["baseline_minutes"] += o.baseline_minutes
            daily_map[day_key]["actual_minutes"] += o.actual_minutes
            daily_map[day_key]["orders"] += 1

    daily_series = [daily_map[k] for k in sorted(daily_map.keys())]
    avg_recovered = round(total_recovered / collected_count, 1) if collected_count > 0 else 0.0

    return {
        "orders": [s.model_dump() for s in serialized],
        "impact_summary": {
            "collected_orders": collected_count,
            "total_minutes_recovered": total_recovered,
            "avg_minutes_recovered": avg_recovered,
            "baseline_minutes": 26,
            "formula": "Break Time Recovered = Baseline (walk + queue + wait + collection) - BreakBite (walk + handover)",
            "daily_series": daily_series,
        },
    }


@router.get("/{order_id}", response_model=OrderOut)
async def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")

    if current_user.role == "STUDENT" and order.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this order.")
    if current_user.role == "RESTAURANT" and current_user.restaurant_id != order.restaurant_id:
        raise HTTPException(status_code=403, detail="Access denied to another restaurant's order.")

    return await _serialize_order(db, order)


@router.get("/{order_id}/token")
async def get_order_handover_token(
    order_id: str,
    rotate: bool = False,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if current_user.role == "STUDENT" and order.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    if order.status in ("FAILED", "REFUNDED"):
        raise HTTPException(status_code=409, detail=f"No handover token available for {order.status} order.")

    now = datetime.now(timezone.utc)
    token = await issue_handover_token(db, order, now=now, force_rotate=rotate)
    pp = (await db.execute(select(PickupPoint).where(PickupPoint.id == order.pickup_point_id))).scalar_one_or_none()
    tok_exp = token.expires_at if token.expires_at.tzinfo else token.expires_at.replace(tzinfo=timezone.utc)
    secs = max(0, int((tok_exp - now).total_seconds()))

    return {
        "token_id": token.id,
        "order_id": order.id,
        "order_number": order.order_number,
        "otp_code": token.otp_code,
        "qr_payload": token.payload_json,
        "expires_at": token.expires_at.isoformat(),
        "seconds_remaining": secs,
        "is_used": token.is_used,
        "pickup_point_name": pp.name if pp else "Main Gate Bay A",
    }


@router.post("/{order_id}/delay-recovery", response_model=OrderOut)
async def apply_delay_recovery(
    order_id: str,
    payload: DelayRecoveryChoiceRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    order = (
        await db.execute(select(Order).where(Order.id == order_id).with_for_update())
    ).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.user_id != current_user.id and current_user.role != "ADMIN":
        raise HTTPException(status_code=403, detail="Only the order owner can choose recovery action.")
    if order.status in ("COLLECTED", "REFUNDED"):
        raise HTTPException(status_code=409, detail=f"Order already {order.status}.")

    old_slot = (await db.execute(select(Slot).where(Slot.id == order.slot_id).with_for_update())).scalar_one()

    if payload.choice == "CANCEL_REFUND":
        prev = order.status
        order.status = "REFUNDED"
        order.delay_recovery_choice = "CANCEL_REFUND"
        order.failure_reason = "Cancelled by student due to slot delay; refunded."
        old_slot.confirmed_count = max(0, old_slot.confirmed_count - 1)
        db.add(
            OrderEvent(
                order_id=order.id,
                from_status=prev,
                to_status="REFUNDED",
                actor_role=current_user.role,
                actor_id=current_user.id,
                note="Student chose cancel & instant refund during slot delay recovery.",
            )
        )
    else:
        # SHIFT_NEXT: find next OPEN slot for same restaurant with capacity
        now = datetime.now(timezone.utc)
        next_slot = (
            await db.execute(
                select(Slot)
                .where(
                    Slot.restaurant_id == order.restaurant_id,
                    Slot.target_handover_at > old_slot.target_handover_at,
                    Slot.status == "OPEN",
                )
                .order_by(Slot.target_handover_at.asc())
                .with_for_update()
            )
        ).scalars().first()
        if next_slot is None or (next_slot.held_count + next_slot.confirmed_count >= next_slot.capacity):
            raise HTTPException(
                status_code=409,
                detail="No open next break slot with available capacity; please choose Cancel & Refund.",
            )
        old_slot.confirmed_count = max(0, old_slot.confirmed_count - 1)
        next_slot.confirmed_count += 1
        order.slot_id = next_slot.id
        order.eta_at = next_slot.target_handover_at - timedelta(minutes=2)
        order.delay_recovery_choice = "SHIFT_NEXT"
        db.add(
            OrderEvent(
                order_id=order.id,
                from_status=order.status,
                to_status=order.status,
                actor_role=current_user.role,
                actor_id=current_user.id,
                note=f"Student shifted order to next wave: {next_slot.break_label}.",
            )
        )

    await db.commit()
    await db.refresh(order)
    await ws_manager.broadcast(
        f"order:{order.id}",
        {"type": "ORDER_UPDATED", "order_id": order.id, "status": order.status},
    )
    return await _serialize_order(db, order)
