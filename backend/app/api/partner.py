import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.core.websocket import ws_manager
from app.models.entities import (
    AckLog,
    Incident,
    MenuItem,
    Order,
    OrderEvent,
    OrderItem,
    PickupPoint,
    Restaurant,
    Slot,
    User,
)
from app.schemas.api import MenuItemCreateUpdate, PrepLogRequest, SlotLimitsUpdateRequest
from app.services.breakclock import recompute_prep_quantiles
from app.services.capacity import compute_capacity_breakdown, compute_effective_capacity, expire_stale_holds_for_slot
from app.services.handover import issue_handover_token
from app.services.storage import upload_menu_item_image

IST = ZoneInfo("Asia/Kolkata")
router = APIRouter(prefix="/api/v1/partner", tags=["partner"])


async def _resolve_restaurant(
    db: AsyncSession,
    current_user: User,
    restaurant_id: Optional[str] = None,
) -> Restaurant:
    target_id = current_user.restaurant_id if current_user.role == "RESTAURANT" else (restaurant_id or current_user.restaurant_id)
    if target_id:
        rest = (await db.execute(select(Restaurant).where(Restaurant.id == target_id))).scalar_one_or_none()
    else:
        rest = (await db.execute(select(Restaurant).order_by(Restaurant.name.asc()))).scalars().first()
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant partner not found.")
    return rest


@router.get("/console")
async def get_partner_console(
    restaurant_id: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    rest = await _resolve_restaurant(db, current_user, restaurant_id)
    now = datetime.now(timezone.utc)
    today_ist = datetime.now(IST).date()

    # Fetch today & tomorrow slots, plus any slot that still has active orders
    slots = list(
        (
            await db.execute(
                select(Slot)
                .where(Slot.restaurant_id == rest.id, Slot.slot_date >= today_ist)
                .order_by(Slot.target_handover_at.asc())
            )
        )
        .scalars()
        .all()
    )
    slot_ids = [s.id for s in slots]

    # Include any earlier slot that has non-terminal orders
    active_extra_orders = list(
        (
            await db.execute(
                select(Order).where(
                    Order.restaurant_id == rest.id,
                    Order.status.in_(["PLACED", "ACKED", "PREPARING", "READY", "STAGED"]),
                )
            )
        )
        .scalars()
        .all()
    )
    for o in active_extra_orders:
        if o.slot_id not in slot_ids:
            extra_slot = (await db.execute(select(Slot).where(Slot.id == o.slot_id))).scalar_one_or_none()
            if extra_slot:
                slots.insert(0, extra_slot)
                slot_ids.append(extra_slot.id)

    pp_map = {
        p.id: p
        for p in (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == rest.campus_id))).scalars().all()
    }

    slot_payloads: List[Dict[str, Any]] = []
    for s in slots:
        await expire_stale_holds_for_slot(db, s, now)
        orders_res = await db.execute(
            select(Order).where(Order.slot_id == s.id).order_by(Order.created_at.asc())
        )
        orders_list = list(orders_res.scalars().all())
        serialized_orders: List[Dict[str, Any]] = []
        for o in orders_list:
            stu = (await db.execute(select(User).where(User.id == o.user_id))).scalar_one_or_none()
            items = list((await db.execute(select(OrderItem).where(OrderItem.order_id == o.id))).scalars().all())
            pp = pp_map.get(o.pickup_point_id)
            serialized_orders.append(
                {
                    "id": o.id,
                    "order_number": o.order_number,
                    "student_name": stu.full_name if stu else "Student",
                    "status": o.status,
                    "total_amount": float(o.total_amount),
                    "pickup_point_name": pp.name if pp else "Gate Bay A",
                    "created_at": o.created_at.isoformat(),
                    "items": [
                        {"name": it.item_name, "quantity": it.quantity, "total_price": float(it.total_price)}
                        for it in items
                    ],
                }
            )

        ack_secs_left = None
        missing_ack_warning = False
        if s.first_order_at and not s.acked_at and s.ack_deadline_at:
            dl_utc = s.ack_deadline_at if s.ack_deadline_at.tzinfo else s.ack_deadline_at.replace(tzinfo=timezone.utc)
            ack_secs_left = max(0, int((dl_utc - now).total_seconds()))
            missing_ack_warning = s.status == "OPEN" and any(o["status"] == "PLACED" for o in serialized_orders)

        cap_info = compute_capacity_breakdown(
            s.kitchen_limit, s.transport_limit, s.pickup_limit, s.time_limit, s.safety_limit
        )
        slot_payloads.append(
            {
                "id": s.id,
                "slot_date": s.slot_date.isoformat(),
                "break_label": s.break_label,
                "target_handover_at": s.target_handover_at.isoformat(),
                "kitchen_limit": s.kitchen_limit,
                "transport_limit": s.transport_limit,
                "pickup_limit": s.pickup_limit,
                "time_limit": s.time_limit,
                "safety_limit": s.safety_limit,
                "capacity": s.capacity,
                "limiting_label": cap_info["limiting_label"],
                "held_count": s.held_count,
                "confirmed_count": s.confirmed_count,
                "remaining_capacity": max(0, s.capacity - (s.held_count + s.confirmed_count)),
                "status": s.status,
                "operating_mode": s.operating_mode,
                "acked_at": s.acked_at.isoformat() if s.acked_at else None,
                "ack_deadline_at": s.ack_deadline_at.isoformat() if s.ack_deadline_at else None,
                "ack_seconds_remaining": ack_secs_left,
                "missing_ack_warning": missing_ack_warning,
                "auto_closed_reason": s.auto_closed_reason,
                "orders": serialized_orders,
            }
        )

    await db.commit()

    menu_items = list(
        (
            await db.execute(
                select(MenuItem).where(MenuItem.restaurant_id == rest.id).order_by(MenuItem.price.asc())
            )
        )
        .scalars()
        .all()
    )
    ack_logs = list(
        (
            await db.execute(
                select(AckLog)
                .where(AckLog.restaurant_id == rest.id)
                .order_by(AckLog.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )

    all_restaurants = list((await db.execute(select(Restaurant).order_by(Restaurant.name.asc()))).scalars().all())

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "cuisine": rest.cuisine,
            "p90_travel_minutes": rest.p90_travel_minutes,
            "staging_minutes": rest.staging_minutes,
            "safety_margin_minutes": rest.safety_margin_minutes,
        },
        "available_restaurants": [{"id": r.id, "name": r.name} for r in all_restaurants]
        if current_user.role == "ADMIN"
        else [],
        "slots": slot_payloads,
        "menu_items": [
            {
                "id": m.id,
                "name": m.name,
                "description": m.description,
                "price": float(m.price),
                "category": m.category,
                "is_veg": m.is_veg,
                "p50_prep_minutes": m.p50_prep_minutes,
                "p90_prep_minutes": m.p90_prep_minutes,
                "p90_travel_minutes": m.p90_travel_minutes,
                "staging_minutes": m.staging_minutes,
                "margin_minutes": m.margin_minutes,
                "prep_samples": json.loads(m.prep_samples_json or "[]"),
                "prep_sample_count": len(json.loads(m.prep_samples_json or "[]")),
                "telemetry_missing": bool(getattr(m, "telemetry_missing", False)),
                "image_url": m.image_url,
                "is_available": m.is_available,
            }
            for m in menu_items
        ],
        "ack_logs": [
            {
                "id": a.id,
                "slot_id": a.slot_id,
                "action": a.action,
                "note": a.note,
                "created_at": a.created_at.isoformat(),
            }
            for a in ack_logs
        ],
    }


@router.post("/slots/{slot_id}/ack")
async def ack_slot(
    slot_id: str,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    slot = (await db.execute(select(Slot).where(Slot.id == slot_id).with_for_update())).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found.")
    if current_user.role == "RESTAURANT" and slot.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Cannot ACK another restaurant's slot.")

    slot.acked_at = now
    if slot.status == "DELAYED":
        slot.status = "OPEN"

    orders = list(
        (await db.execute(select(Order).where(Order.slot_id == slot.id, Order.status == "PLACED"))).scalars().all()
    )
    for o in orders:
        o.status = "ACKED"
        db.add(
            OrderEvent(
                order_id=o.id,
                from_status="PLACED",
                to_status="ACKED",
                actor_role=current_user.role,
                actor_id=current_user.id,
                note=f"Slot batch acknowledged by partner ({current_user.full_name}).",
            )
        )

    db.add(
        AckLog(
            slot_id=slot.id,
            restaurant_id=slot.restaurant_id,
            actor_id=current_user.id,
            action="ACK",
            note=f"Accepted {len(orders)} pending orders in batch.",
        )
    )
    await db.commit()

    for o in orders:
        await ws_manager.broadcast(
            f"order:{o.id}",
            {"type": "ORDER_UPDATED", "order_id": o.id, "status": "ACKED"},
        )

    return {"acked": True, "slot_id": slot.id, "orders_acked": len(orders)}


@router.post("/slots/{slot_id}/reject")
async def reject_slot(
    slot_id: str,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    slot = (await db.execute(select(Slot).where(Slot.id == slot_id).with_for_update())).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found.")
    if current_user.role == "RESTAURANT" and slot.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Cannot reject another restaurant's slot.")

    slot.status = "CLOSED"
    slot.auto_closed_reason = "Slot rejected by restaurant partner."

    orders = list(
        (
            await db.execute(
                select(Order).where(Order.slot_id == slot.id, Order.status.in_(["PLACED", "ACKED"]))
            )
        )
        .scalars()
        .all()
    )
    for o in orders:
        prev = o.status
        o.status = "REFUNDED"
        o.failure_reason = "Slot batch rejected by restaurant partner; refunded."
        slot.confirmed_count = max(0, slot.confirmed_count - 1)
        db.add(
            OrderEvent(
                order_id=o.id,
                from_status=prev,
                to_status="REFUNDED",
                actor_role=current_user.role,
                actor_id=current_user.id,
                note="Partner rejected batch; instant refund triggered.",
            )
        )

    db.add(
        AckLog(
            slot_id=slot.id,
            restaurant_id=slot.restaurant_id,
            actor_id=current_user.id,
            action="REJECT",
            note=f"Rejected slot and refunded {len(orders)} orders.",
        )
    )
    db.add(
        Incident(
            campus_id=slot.campus_id,
            slot_id=slot.id,
            incident_type="SLOT_AUTO_CLOSED",
            severity="WARN",
            message=f"Partner rejected slot {slot.break_label}; {len(orders)} orders refunded.",
            resolution_status="RESOLVED",
            resolved_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()

    for o in orders:
        await ws_manager.broadcast(
            f"order:{o.id}",
            {"type": "ORDER_UPDATED", "order_id": o.id, "status": "REFUNDED"},
        )

    return {"rejected": True, "slot_id": slot.id, "orders_refunded": len(orders)}


@router.post("/slots/{slot_id}/mark-ready")
async def mark_slot_ready(
    slot_id: str,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    slot = (await db.execute(select(Slot).where(Slot.id == slot_id))).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found.")
    if current_user.role == "RESTAURANT" and slot.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    orders = list(
        (
            await db.execute(
                select(Order).where(
                    Order.slot_id == slot.id,
                    Order.status.in_(["PLACED", "ACKED", "PREPARING"]),
                )
            )
        )
        .scalars()
        .all()
    )
    now = datetime.now(timezone.utc)
    if not slot.acked_at:
        slot.acked_at = now
    for o in orders:
        prev = o.status
        o.status = "READY"
        db.add(
            OrderEvent(
                order_id=o.id,
                from_status=prev,
                to_status="READY",
                actor_role=current_user.role,
                actor_id=current_user.id,
                note="Wave batch marked READY for dispatch to campus staging bay.",
            )
        )

    db.add(
        AckLog(
            slot_id=slot.id,
            restaurant_id=slot.restaurant_id,
            actor_id=current_user.id,
            action="MARK_READY",
            note=f"Marked {len(orders)} orders READY for pickup.",
        )
    )
    await db.commit()

    for o in orders:
        await issue_handover_token(db, o, now=now)
        await ws_manager.broadcast(
            f"order:{o.id}",
            {"type": "ORDER_UPDATED", "order_id": o.id, "status": "READY"},
        )

    return {"ready": True, "slot_id": slot.id, "orders_marked_ready": len(orders)}


@router.post("/orders/{order_id}/status")
async def update_order_status(
    order_id: str,
    target_status: str = Query(..., pattern="^(ACKED|PREPARING|READY|STAGED|REFUNDED)$"),
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    order = (await db.execute(select(Order).where(Order.id == order_id).with_for_update())).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if current_user.role == "RESTAURANT" and order.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    prev = order.status
    if prev in ("COLLECTED", "REFUNDED"):
        raise HTTPException(status_code=409, detail=f"Order already finalized as {prev}.")

    now = datetime.now(timezone.utc)
    order.status = target_status
    if target_status in ("ACKED", "PREPARING", "READY"):
        slot = (await db.execute(select(Slot).where(Slot.id == order.slot_id))).scalar_one_or_none()
        if slot and not slot.acked_at:
            slot.acked_at = now
    if target_status == "REFUNDED":
        slot = (await db.execute(select(Slot).where(Slot.id == order.slot_id).with_for_update())).scalar_one_or_none()
        if slot:
            slot.confirmed_count = max(0, slot.confirmed_count - 1)
        order.failure_reason = "Rejected by restaurant partner; refunded."

    db.add(
        OrderEvent(
            order_id=order.id,
            from_status=prev,
            to_status=target_status,
            actor_role=current_user.role,
            actor_id=current_user.id,
            note=f"Partner updated order status from {prev} to {target_status}.",
        )
    )
    await db.commit()
    await db.refresh(order)

    if target_status in ("READY", "STAGED"):
        await issue_handover_token(db, order, now=now)

    await ws_manager.broadcast(
        f"order:{order.id}",
        {"type": "ORDER_UPDATED", "order_id": order.id, "status": order.status},
    )
    return {"order_id": order.id, "status": order.status}


@router.put("/slots/{slot_id}/limits")
async def update_slot_limits(
    slot_id: str,
    payload: SlotLimitsUpdateRequest,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    slot = (await db.execute(select(Slot).where(Slot.id == slot_id).with_for_update())).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found.")
    if current_user.role == "RESTAURANT" and slot.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    new_cap = compute_effective_capacity(
        payload.kitchen_limit,
        payload.transport_limit,
        payload.pickup_limit,
        payload.time_limit,
        payload.safety_limit,
    )
    active_used = slot.held_count + slot.confirmed_count
    if new_cap < active_used:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot shrink slot capacity to {new_cap} below currently held/confirmed orders ({active_used}).",
        )

    slot.kitchen_limit = payload.kitchen_limit
    slot.transport_limit = payload.transport_limit
    slot.pickup_limit = payload.pickup_limit
    slot.time_limit = payload.time_limit
    slot.safety_limit = payload.safety_limit
    slot.capacity = new_cap
    if payload.status:
        slot.status = payload.status

    await db.commit()
    return {
        "id": slot.id,
        "capacity": slot.capacity,
        "status": slot.status,
        "remaining_capacity": max(0, slot.capacity - (slot.held_count + slot.confirmed_count)),
    }


@router.post("/menu")
async def create_menu_item(
    payload: MenuItemCreateUpdate,
    restaurant_id: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    if payload.p90_prep_minutes < payload.p50_prep_minutes:
        raise HTTPException(status_code=400, detail="P90 prep minutes must be >= P50 prep minutes.")
    rest = await _resolve_restaurant(db, current_user, restaurant_id)

    item = MenuItem(
        restaurant_id=rest.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        price=Decimal(str(round(payload.price, 2))),
        category=payload.category.strip(),
        is_veg=payload.is_veg,
        p50_prep_minutes=payload.p50_prep_minutes,
        p90_prep_minutes=payload.p90_prep_minutes,
        p90_travel_minutes=payload.p90_travel_minutes,
        staging_minutes=payload.staging_minutes,
        margin_minutes=payload.margin_minutes,
        prep_samples_json=json.dumps([] if payload.telemetry_missing else [float(payload.p50_prep_minutes), float(payload.p90_prep_minutes)]),
        telemetry_missing=payload.telemetry_missing,
        is_available=payload.is_available,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {
        "id": item.id,
        "name": item.name,
        "price": float(item.price),
        "p50_prep_minutes": item.p50_prep_minutes,
        "p90_prep_minutes": item.p90_prep_minutes,
        "is_available": item.is_available,
    }


@router.put("/menu/{item_id}")
async def update_menu_item(
    item_id: str,
    payload: MenuItemCreateUpdate,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    if payload.p90_prep_minutes < payload.p50_prep_minutes:
        raise HTTPException(status_code=400, detail="P90 prep minutes must be >= P50 prep minutes.")
    item = (await db.execute(select(MenuItem).where(MenuItem.id == item_id))).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    if current_user.role == "RESTAURANT" and item.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    item.name = payload.name.strip()
    item.description = payload.description.strip()
    item.price = Decimal(str(round(payload.price, 2)))
    item.category = payload.category.strip()
    item.is_veg = payload.is_veg
    item.p50_prep_minutes = payload.p50_prep_minutes
    item.p90_prep_minutes = payload.p90_prep_minutes
    item.p90_travel_minutes = payload.p90_travel_minutes
    item.staging_minutes = payload.staging_minutes
    item.margin_minutes = payload.margin_minutes
    item.telemetry_missing = payload.telemetry_missing
    item.is_available = payload.is_available
    await db.commit()
    return {"id": item.id, "updated": True}


@router.post("/menu/{item_id}/prep-log")
async def log_stopwatch_prep_time(
    item_id: str,
    payload: PrepLogRequest,
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    item = (await db.execute(select(MenuItem).where(MenuItem.id == item_id).with_for_update())).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    if current_user.role == "RESTAURANT" and item.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    samples = json.loads(item.prep_samples_json or "[]")
    samples.append(round(payload.observed_minutes, 2))
    samples = samples[-25:]
    p50, p90 = recompute_prep_quantiles(samples)

    item.prep_samples_json = json.dumps(samples)
    if p50 is not None and p90 is not None:
        item.p50_prep_minutes = p50
        item.p90_prep_minutes = p90
        item.telemetry_missing = False
    await db.commit()

    return {
        "item_id": item.id,
        "observed_minutes": round(payload.observed_minutes, 2),
        "p50_prep_minutes": p50,
        "p90_prep_minutes": p90,
        "prep_sample_count": len(samples),
        "samples": samples,
    }


@router.post("/menu/{item_id}/image")
async def upload_menu_image(
    item_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles("RESTAURANT", "ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    item = (await db.execute(select(MenuItem).where(MenuItem.id == item_id))).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    if current_user.role == "RESTAURANT" and item.restaurant_id != current_user.restaurant_id:
        raise HTTPException(status_code=403, detail="Forbidden.")

    result = await upload_menu_item_image(item_id, file)
    item.image_url = result["image_url"]
    await db.commit()
    return {
        "item_id": item.id,
        "image_url": item.image_url,
        "storage_mode": result["storage_mode"],
        "bucket": result["bucket"],
    }
