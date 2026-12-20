from datetime import datetime, time, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api.breaks import parse_reference_now_ist
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import BreakWindow, Campus, MenuItem, PickupPoint, Restaurant, Slot, User
from app.services.breakclock import evaluate_break_clock
from app.services.capacity import expire_stale_holds_for_slot
from app.services.recovery import resolve_operating_mode
from app.services.seed_service import ensure_slots_for_date

IST = ZoneInfo("Asia/Kolkata")
router = APIRouter(prefix="/api/v1/menu", tags=["menu"])


@router.get("/quick-pick")
async def get_quick_pick_menu(
    break_id: Optional[str] = Query(default=None),
    at_time: Optional[str] = Query(default=None, description="Optional HH:MM simulated clock override"),
    pickup_point_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    now_ist = parse_reference_now_ist(at_time)
    now_utc = now_ist.astimezone(timezone.utc)

    campus = (
        await db.execute(
            select(Campus).where(Campus.id == current_user.campus_id)
            if current_user.campus_id
            else select(Campus)
        )
    ).scalars().first()
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found.")

    bw: Optional[BreakWindow] = None
    if break_id:
        bw = (await db.execute(select(BreakWindow).where(BreakWindow.id == break_id))).scalar_one_or_none()
    if bw is None:
        all_bws = list(
            (
                await db.execute(
                    select(BreakWindow)
                    .where(BreakWindow.campus_id == campus.id, BreakWindow.is_active.is_(True))
                    .order_by(BreakWindow.start_time.asc())
                )
            )
            .scalars()
            .all()
        )
        # Pick earliest matching break that hasn't passed at reference clock, else first
        for cand in all_bws:
            hh, mm = map(int, cand.start_time.split(":"))
            if datetime.combine(now_ist.date(), time(hh, mm), tzinfo=IST) >= now_ist:
                bw = cand
                break
        if bw is None and all_bws:
            bw = all_bws[0]

    if bw is None:
        raise HTTPException(status_code=404, detail="No active break windows configured.")

    hh, mm = map(int, bw.start_time.split(":"))
    target_ist = datetime.combine(now_ist.date(), time(hh, mm), tzinfo=IST)
    if target_ist < now_ist and not at_time:
        # Next occurrence tomorrow if current break already passed in live clock
        target_ist = target_ist + timedelta_days(1)
    target_utc = target_ist.astimezone(timezone.utc)

    await ensure_slots_for_date(db, campus, target_ist.date(), now_utc=now_utc)
    await db.flush()

    pp_id = pickup_point_id or current_user.preferred_pickup_point_id
    pp = (
        await db.execute(select(PickupPoint).where(PickupPoint.id == pp_id))
    ).scalar_one_or_none() if pp_id else None
    if pp is None:
        pp = (
            await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))
        ).scalars().first()

    mcp = get_swiggy_mcp_client()
    await mcp.discover_restaurants(campus.id)
    mode_info = resolve_operating_mode(campus, pp)

    restaurants = list(
        (
            await db.execute(
                select(Restaurant)
                .where(Restaurant.campus_id == campus.id, Restaurant.is_active.is_(True))
                .options(selectinload(Restaurant.menu_items))
                .order_by(Restaurant.name.asc())
            )
        )
        .scalars()
        .all()
    )

    response_restaurants: List[Dict[str, Any]] = []
    for rest in restaurants:
        await mcp.get_menu(rest.id)

        # Find or create matching slot for this restaurant and target_utc
        slot = (
            await db.execute(
                select(Slot)
                .where(
                    Slot.restaurant_id == rest.id,
                    Slot.slot_date == target_ist.date(),
                    Slot.target_handover_at == target_utc,
                )
            )
        ).scalars().first()

        if slot is None:
            # Create slot dynamically if student added a brand-new timetable window
            slot = Slot(
                campus_id=campus.id,
                restaurant_id=rest.id,
                break_window_id=bw.id,
                pickup_point_id=pp.id if pp else "",
                slot_date=target_ist.date(),
                break_label=f"{bw.label} ({bw.start_time})",
                target_handover_at=target_utc,
                early_reserve_opens_at=target_utc - timedelta_mins(bw.early_reserve_open_minutes),
                quick_pick_opens_at=target_utc - timedelta_mins(bw.quick_pick_open_minutes),
                kitchen_limit=8,
                transport_limit=10,
                pickup_limit=12,
                time_limit=8,
                safety_limit=8,
                capacity=8,
                held_count=0,
                confirmed_count=0,
                status="OPEN",
                operating_mode=mode_info["mode"],
            )
            db.add(slot)
            await db.flush()

        # Expire stale holds on this slot cleanly
        await expire_stale_holds_for_slot(db, slot, datetime.now(timezone.utc))
        remaining = max(0, slot.capacity - (slot.held_count + slot.confirmed_count))

        evaluated_items: List[Dict[str, Any]] = []
        feasible_count = 0
        hidden_count = 0
        for mi in sorted(rest.menu_items, key=lambda m: float(m.price)):
            bc = evaluate_break_clock(
                now=now_ist,
                target_handover_at=target_ist,
                p90_prep_minutes=mi.p90_prep_minutes,
                p90_travel_minutes=mi.p90_travel_minutes,
                staging_minutes=mi.staging_minutes,
                margin_minutes=mi.margin_minutes,
            )
            is_feasible = bc.feasible and mi.is_available and slot.status in ("OPEN", "CLOSING") and mode_info["mode"] != "D"
            if is_feasible:
                feasible_count += 1
            else:
                hidden_count += 1

            evaluated_items.append(
                {
                    "id": mi.id,
                    "restaurant_id": rest.id,
                    "name": mi.name,
                    "description": mi.description,
                    "price": float(mi.price),
                    "category": mi.category,
                    "is_veg": mi.is_veg,
                    "image_url": mi.image_url,
                    "is_available": mi.is_available,
                    "p50_prep_minutes": mi.p50_prep_minutes,
                    "p90_prep_minutes": mi.p90_prep_minutes,
                    "p90_travel_minutes": mi.p90_travel_minutes,
                    "staging_minutes": mi.staging_minutes,
                    "margin_minutes": mi.margin_minutes,
                    "feasible": is_feasible,
                    "latest_safe_order_hhmm": bc.latest_safe_order_hhmm,
                    "latest_safe_order_at": bc.latest_safe_order_at.astimezone(timezone.utc).isoformat(),
                    "total_required_minutes": bc.total_required_minutes,
                    "minutes_remaining": bc.minutes_remaining,
                    "reason": bc.reason if mi.is_available else "Item currently paused by restaurant.",
                }
            )

        response_restaurants.append(
            {
                "id": rest.id,
                "name": rest.name,
                "cuisine": rest.cuisine,
                "slot": {
                    "id": slot.id,
                    "break_label": slot.break_label,
                    "target_handover_at": slot.target_handover_at.isoformat(),
                    "capacity": slot.capacity,
                    "held_count": slot.held_count,
                    "confirmed_count": slot.confirmed_count,
                    "remaining_capacity": remaining,
                    "status": slot.status,
                    "operating_mode": mode_info["mode"],
                },
                "feasible_count": feasible_count,
                "hidden_count": hidden_count,
                "items": evaluated_items,
            }
        )

    await db.commit()

    return {
        "mcp_mode": mcp.adapter_label,
        "clock_mode": "SIMULATED" if at_time else "LIVE",
        "reference_hhmm": now_ist.strftime("%H:%M"),
        "break_window": {
            "id": bw.id,
            "label": bw.label,
            "start_time": bw.start_time,
            "end_time": bw.end_time,
            "target_handover_at": target_utc.isoformat(),
        },
        "operating_mode": mode_info,
        "pickup_point": {
            "id": pp.id,
            "name": pp.name,
            "code": pp.code,
            "mode": pp.mode,
            "instructions": pp.instructions,
        }
        if pp
        else None,
        "restaurants": response_restaurants,
    }


def timedelta_days(days: int):
    from datetime import timedelta

    return timedelta(days=days)


def timedelta_mins(mins: int):
    from datetime import timedelta

    return timedelta(minutes=mins)
