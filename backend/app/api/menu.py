import json
from datetime import datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api.breaks import parse_reference_now_ist
from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models.entities import BreakWindow, Campus, Hold, PickupPoint, Restaurant, Slot, User
from app.services.breakclock import evaluate_break_clock
from app.services.capacity import compute_capacity_breakdown, expire_stale_holds_for_slot
from app.services.recovery import resolve_operating_mode
from app.services.seed_service import ensure_slots_for_date

IST = ZoneInfo("Asia/Kolkata")
router = APIRouter(prefix="/api/v1/menu", tags=["menu"])


@router.get("/quick-pick")
async def get_quick_pick_menu(
    break_id: Optional[str] = Query(default=None),
    at_time: Optional[str] = Query(default=None, description="Optional HH:MM simulated clock override"),
    pickup_point_id: Optional[str] = Query(default=None),
    window_mode: str = Query(default="QUICK_PICK", pattern="^(QUICK_PICK|EARLY_RESERVE|ALL)$"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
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

    all_bws = list(
        (
            await db.execute(
                select(BreakWindow)
                .where(
                    BreakWindow.campus_id == campus.id,
                    BreakWindow.timetable_id.is_(None),
                    BreakWindow.is_active.is_(True),
                )
                .order_by(BreakWindow.start_time.asc())
            )
        )
        .scalars()
        .all()
    )
    if not all_bws:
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

    bw: Optional[BreakWindow] = None
    if break_id:
        bw = next((cand for cand in all_bws if cand.id == break_id), None)
        if bw is None:
            bw = (await db.execute(select(BreakWindow).where(BreakWindow.id == break_id))).scalar_one_or_none()
    if bw is None:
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
    eh, em = map(int, bw.end_time.split(":"))
    target_ist = datetime.combine(now_ist.date(), time(hh, mm), tzinfo=IST)
    if target_ist < now_ist and not at_time:
        target_ist = target_ist + timedelta(days=1)
    target_utc = target_ist.astimezone(timezone.utc)
    break_end_ist = datetime.combine(target_ist.date(), time(eh, em), tzinfo=IST)
    duration_minutes = max(5, int((break_end_ist - target_ist).total_seconds() / 60.0))

    await ensure_slots_for_date(db, campus, target_ist.date(), now_utc=now_utc)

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

    # Auto-fallback pickup point to Mode B when campus lacks written approval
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

    # Build next feasible break window lookup for infeasible items
    def find_next_feasible_break(total_req: Optional[int]) -> Optional[Dict[str, str]]:
        if total_req is None:
            return None
        for cand in all_bws:
            if cand.id == bw.id:
                continue
            ch, cm = map(int, cand.start_time.split(":"))
            cand_ist = datetime.combine(now_ist.date(), time(ch, cm), tzinfo=IST)
            if cand_ist <= target_ist:
                cand_ist = cand_ist + timedelta(days=1)
            latest_safe = cand_ist - timedelta(minutes=total_req)
            if now_ist <= latest_safe:
                return {
                    "id": cand.id,
                    "label": cand.label,
                    "start_time": cand.start_time,
                    "latest_safe_hhmm": latest_safe.strftime("%H:%M"),
                }
        return None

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

    # Batch fetch all slots for this break window in ONE query (eliminates N+1 round-trips)
    rest_ids = [r.id for r in restaurants]
    slot_rows = list(
        (
            await db.execute(
                select(Slot).where(
                    Slot.restaurant_id.in_(rest_ids),
                    Slot.slot_date == target_ist.date(),
                    Slot.target_handover_at == target_utc,
                )
            )
        )
        .scalars()
        .all()
    ) if rest_ids else []
    slots_by_rest: Dict[str, Slot] = {s.restaurant_id: s for s in slot_rows}

    created_slots = False
    for rest in restaurants:
        if rest.id not in slots_by_rest:
            new_slot = Slot(
                campus_id=campus.id,
                restaurant_id=rest.id,
                break_window_id=bw.id,
                pickup_point_id=pp.id if pp else "",
                slot_date=target_ist.date(),
                break_label=f"{bw.label} ({bw.start_time})",
                target_handover_at=target_utc,
                early_reserve_opens_at=target_utc - timedelta(minutes=bw.early_reserve_open_minutes),
                quick_pick_opens_at=target_utc - timedelta(minutes=bw.quick_pick_open_minutes),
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
            db.add(new_slot)
            slots_by_rest[rest.id] = new_slot
            created_slots = True

    if created_slots:
        await db.flush()

    # Batch check for expired holds across all displayed slots in ONE lightweight read query
    slot_ids = [s.id for s in slots_by_rest.values() if s.id]
    now_real_utc = datetime.now(timezone.utc)
    dirty_slot_ids = set()
    if slot_ids:
        dirty_slot_ids = set(
            (
                await db.execute(
                    select(Hold.slot_id)
                    .where(
                        Hold.slot_id.in_(slot_ids),
                        Hold.status == "ACTIVE",
                        Hold.expires_at <= now_real_utc,
                    )
                    .distinct()
                )
            )
            .scalars()
            .all()
        )
    for rest in restaurants:
        slot = slots_by_rest[rest.id]
        if slot.id in dirty_slot_ids:
            await expire_stale_holds_for_slot(db, slot, now_real_utc)

    response_restaurants: List[Dict[str, Any]] = []
    for rest in restaurants:
        slot = slots_by_rest[rest.id]
        cap_breakdown = compute_capacity_breakdown(
            slot.kitchen_limit,
            slot.transport_limit,
            slot.pickup_limit,
            slot.time_limit,
            slot.safety_limit,
        )
        remaining = max(0, slot.capacity - (slot.held_count + slot.confirmed_count))

        evaluated_items: List[Dict[str, Any]] = []
        feasible_count = 0
        hidden_count = 0
        withheld_count = 0
        for mi in sorted(rest.menu_items, key=lambda m: float(m.price)):
            samples = json.loads(mi.prep_samples_json or "[]")
            sample_count = len(samples)
            telemetry_missing = bool(getattr(mi, "telemetry_missing", False))

            bc = evaluate_break_clock(
                now=now_ist,
                target_handover_at=target_ist,
                p90_prep_minutes=None if telemetry_missing else mi.p90_prep_minutes,
                p90_travel_minutes=mi.p90_travel_minutes,
                staging_minutes=mi.staging_minutes,
                margin_minutes=mi.margin_minutes,
                prep_sample_count=sample_count,
                min_required_samples=settings.MIN_PREP_SAMPLES,
                telemetry_missing=telemetry_missing,
            )

            mode_blocks_timed = mode_info["mode"] == "D"
            is_feasible = (
                bc.feasible
                and mi.is_available
                and slot.status in ("OPEN", "CLOSING")
                and not mode_blocks_timed
            )
            if bc.status.startswith("WITHHELD"):
                withheld_count += 1
            if is_feasible:
                feasible_count += 1
            else:
                hidden_count += 1

            # Upfront full payable price estimate matching MockSwiggyMcpClient quote
            price_val = float(mi.price)
            est_discount = 4.0 if price_val >= 40 else 2.0
            est_payable = round(max(0.0, price_val + 6.0 + 2.0 - est_discount), 2)

            next_slot_hint = (
                None if (is_feasible or bc.status.startswith("WITHHELD")) else find_next_feasible_break(bc.total_required_minutes)
            )

            item_reason = bc.reason
            if mode_blocks_timed:
                item_reason = "Timed offer suspended (Mode D — no verified fulfilment path)."
            elif not mi.is_available:
                item_reason = "Item currently paused by restaurant partner."

            evaluated_items.append(
                {
                    "id": mi.id,
                    "restaurant_id": rest.id,
                    "name": mi.name,
                    "description": mi.description,
                    "price": price_val,
                    "estimated_payable_total": est_payable,
                    "estimated_delivery_fee": 6.0,
                    "estimated_platform_fee": 2.0,
                    "estimated_discount": est_discount,
                    "category": mi.category,
                    "is_veg": mi.is_veg,
                    "image_url": mi.image_url,
                    "is_available": mi.is_available,
                    "p50_prep_minutes": mi.p50_prep_minutes,
                    "p90_prep_minutes": None if telemetry_missing else mi.p90_prep_minutes,
                    "p90_travel_minutes": mi.p90_travel_minutes,
                    "staging_minutes": mi.staging_minutes,
                    "margin_minutes": mi.margin_minutes,
                    "prep_samples": samples,
                    "prep_sample_count": sample_count,
                    "min_required_samples": settings.MIN_PREP_SAMPLES,
                    "telemetry_missing": telemetry_missing,
                    "breakclock_status": (
                        "BLOCKED_MODE_D" if mode_blocks_timed else ("PAUSED" if not mi.is_available else bc.status)
                    ),
                    "feasible": is_feasible,
                    "latest_safe_order_hhmm": bc.latest_safe_order_hhmm,
                    "latest_safe_order_at": bc.latest_safe_order_at.astimezone(timezone.utc).isoformat()
                    if bc.latest_safe_order_at
                    else None,
                    "total_required_minutes": bc.total_required_minutes,
                    "minutes_remaining": bc.minutes_remaining,
                    "reason": item_reason,
                    "next_feasible_break": next_slot_hint,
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
                    "limiting_factors": cap_breakdown["limiting_factors"],
                    "limiting_label": cap_breakdown["limiting_label"],
                    "capacity_factors": cap_breakdown["factors"],
                    "status": slot.status,
                    "operating_mode": mode_info["mode"],
                },
                "feasible_count": feasible_count,
                "hidden_count": hidden_count,
                "withheld_count": withheld_count,
                "items": evaluated_items,
            }
        )

    if created_slots or dirty_slot_ids:
        await db.commit()

    return {
        "mcp_mode": mcp.adapter_label,
        "clock_mode": "SIMULATED" if at_time else "LIVE",
        "window_mode": window_mode,
        "reference_hhmm": now_ist.strftime("%H:%M"),
        "break_window": {
            "id": bw.id,
            "label": bw.label,
            "start_time": bw.start_time,
            "end_time": bw.end_time,
            "duration_minutes": duration_minutes,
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
