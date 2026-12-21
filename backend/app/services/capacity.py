import asyncio
import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.entities import Hold, MenuItem, Slot

HOLD_DISCLAIMER = (
    "Internal BreakBite slot hold only — reserves wave slot capacity in this prototype "
    "and does NOT lock a live restaurant kitchen or Swiggy delivery rider."
)

# Per-slot asyncio locks serialize concurrent local SQLite transactions cleanly.
# On PostgreSQL, real row-level SELECT ... FOR UPDATE enforces cross-process atomicity.
_sqlite_slot_locks: Dict[str, asyncio.Lock] = {}


def _get_slot_lock(slot_id: str) -> asyncio.Lock:
    lock = _sqlite_slot_locks.get(slot_id)
    if lock is None:
        lock = asyncio.Lock()
        _sqlite_slot_locks[slot_id] = lock
    return lock


def compute_effective_capacity(
    kitchen_limit: int,
    transport_limit: int,
    pickup_limit: int,
    time_limit: int,
    safety_limit: int,
) -> int:
    """Capacity per slot = min(Kitchen, Route/Transport, Pickup, Time, Safety) limits."""
    return max(0, min(kitchen_limit, transport_limit, pickup_limit, time_limit, safety_limit))


def compute_capacity_breakdown(
    kitchen_limit: int,
    transport_limit: int,
    pickup_limit: int,
    time_limit: int,
    safety_limit: int,
) -> Dict[str, Any]:
    factors: List[Tuple[str, int]] = [
        ("Kitchen", int(kitchen_limit)),
        ("Route", int(transport_limit)),
        ("Pickup", int(pickup_limit)),
        ("Time", int(time_limit)),
        ("Safety", int(safety_limit)),
    ]
    effective = max(0, min(v for _, v in factors))
    bottlenecks = [name for name, val in factors if val == effective]
    return {
        "effective_capacity": effective,
        "limiting_factors": bottlenecks,
        "limiting_label": " & ".join(bottlenecks),
        "factors": {name.lower(): val for name, val in factors},
    }


async def expire_stale_holds_for_slot(db: AsyncSession, slot: Slot, now: datetime) -> int:
    """Marks expired ACTIVE holds on a locked slot row as EXPIRED and releases capacity."""
    settings = get_settings()
    stmt = select(Hold).where(Hold.slot_id == slot.id, Hold.status == "ACTIVE", Hold.expires_at <= now)
    if not settings.using_sqlite:
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    expired_holds = list(res.scalars().all())
    if not expired_holds:
        return 0

    for h in expired_holds:
        h.status = "EXPIRED"

    await db.flush()

    active_stmt = select(Hold).where(Hold.slot_id == slot.id, Hold.status == "ACTIVE")
    active_res = await db.execute(active_stmt)
    slot.held_count = len(list(active_res.scalars().all()))
    return len(expired_holds)


async def expire_all_stale_holds(db: AsyncSession, now: Optional[datetime] = None) -> int:
    """Background worker helper: releases all expired ACTIVE holds across slots safely under lock."""
    settings = get_settings()
    now = now or datetime.now(timezone.utc)
    stmt = select(Hold.slot_id).where(Hold.status == "ACTIVE", Hold.expires_at <= now).distinct()
    res = await db.execute(stmt)
    slot_ids = list(res.scalars().all())
    total_expired = 0

    for slot_id in slot_ids:
        async def _expire_one() -> int:
            slot_stmt = select(Slot).where(Slot.id == slot_id)
            if not settings.using_sqlite:
                slot_stmt = slot_stmt.with_for_update()
            slot_res = await db.execute(slot_stmt)
            slot = slot_res.scalar_one_or_none()
            if slot is not None:
                return await expire_stale_holds_for_slot(db, slot, now)
            return 0

        if settings.using_sqlite:
            async with _get_slot_lock(slot_id):
                total_expired += await _expire_one()
        else:
            total_expired += await _expire_one()

    await db.commit()
    return total_expired


async def _create_atomic_hold_impl(
    db: AsyncSession,
    slot_id: str,
    user_id: str,
    items_payload: List[Dict[str, Any]],
    now: Optional[datetime] = None,
    prevent_duplicate: bool = False,
) -> Hold:
    settings = get_settings()
    now = now or datetime.now(timezone.utc)

    if not items_payload:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cart must contain at least one item to acquire a slot hold.",
        )

    slot_stmt = select(Slot).where(Slot.id == slot_id)
    if not settings.using_sqlite:
        slot_stmt = slot_stmt.with_for_update()
    slot_res = await db.execute(slot_stmt)
    slot = slot_res.scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Break slot not found.")

    await expire_stale_holds_for_slot(db, slot, now)

    if slot.status not in ("OPEN", "CLOSING"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Slot is currently {slot.status} and cannot accept holds.",
        )
    if slot.operating_mode == "D":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Slot is disabled (Mode D — no timed promise) due to campus serviceability rules.",
        )

    item_ids = [item["menu_item_id"] for item in items_payload]
    mi_res = await db.execute(
        select(MenuItem).where(MenuItem.id.in_(item_ids), MenuItem.restaurant_id == slot.restaurant_id)
    )
    menu_map = {m.id: m for m in mi_res.scalars().all()}

    normalized_items: List[Dict[str, Any]] = []
    subtotal = Decimal("0.00")
    for req_item in items_payload:
        mi = menu_map.get(req_item["menu_item_id"])
        if mi is None or not mi.is_available:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Menu item {req_item['menu_item_id']} is unavailable for this restaurant slot.",
            )
        if getattr(mi, "telemetry_missing", False):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{mi.name}' is withheld due to missing prep telemetry and cannot hold a timed slot.",
            )
        samples = json.loads(mi.prep_samples_json or "[]")
        if len(samples) < settings.MIN_PREP_SAMPLES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"'{mi.name}' is withheld due to thin prep sample ({len(samples)}/{settings.MIN_PREP_SAMPLES} samples)."
                ),
            )
        qty = int(req_item.get("quantity", 1))
        if qty < 1 or qty > 5:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Item quantity must be between 1 and 5 per individual order.",
            )
        line_total = (Decimal(mi.price) * qty).quantize(Decimal("0.01"))
        subtotal += line_total
        normalized_items.append(
            {
                "menu_item_id": mi.id,
                "name": mi.name,
                "quantity": qty,
                "unit_price": float(mi.price),
                "total_price": float(line_total),
            }
        )

    existing_user_hold_stmt = select(Hold).where(Hold.user_id == user_id, Hold.status == "ACTIVE")
    if not settings.using_sqlite:
        existing_user_hold_stmt = existing_user_hold_stmt.with_for_update()
    existing_holds = list((await db.execute(existing_user_hold_stmt)).scalars().all())

    for eh in existing_holds:
        if eh.slot_id == slot.id and prevent_duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have an active internal hold on this break slot. Release it before creating another.",
            )

    for eh in existing_holds:
        if eh.slot_id == slot.id:
            eh.status = "RELEASED"
            slot.held_count = max(0, slot.held_count - 1)
        else:
            other_stmt = select(Slot).where(Slot.id == eh.slot_id)
            if not settings.using_sqlite:
                other_stmt = other_stmt.with_for_update()
            other_slot = (await db.execute(other_stmt)).scalar_one_or_none()
            eh.status = "RELEASED"
            if other_slot is not None:
                other_slot.held_count = max(0, other_slot.held_count - 1)

    await db.flush()

    remaining = slot.capacity - (slot.held_count + slot.confirmed_count)
    if remaining <= 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Slot capacity full (0 of {slot.capacity} left). No overselling allowed.",
        )

    expires_at = now + timedelta(seconds=settings.HOLD_TTL_SECONDS)
    hold = Hold(
        slot_id=slot.id,
        user_id=user_id,
        restaurant_id=slot.restaurant_id,
        items_json=json.dumps(normalized_items),
        subtotal=subtotal,
        status="ACTIVE",
        expires_at=expires_at,
    )
    db.add(hold)
    slot.held_count += 1
    await db.commit()
    await db.refresh(hold)
    return hold


async def create_atomic_hold(
    db: AsyncSession,
    slot_id: str,
    user_id: str,
    items_payload: List[Dict[str, Any]],
    now: Optional[datetime] = None,
    prevent_duplicate: bool = False,
) -> Hold:
    """
    Acquires a 2-minute internal slot hold atomically.
    Uses PostgreSQL SELECT ... FOR UPDATE in prod and per-slot asyncio.Lock on local SQLite.
    Guarantees zero capacity overselling under concurrent load.
    """
    settings = get_settings()
    if settings.using_sqlite:
        async with _get_slot_lock(slot_id):
            return await _create_atomic_hold_impl(
                db, slot_id, user_id, items_payload, now=now, prevent_duplicate=prevent_duplicate
            )
    return await _create_atomic_hold_impl(
        db, slot_id, user_id, items_payload, now=now, prevent_duplicate=prevent_duplicate
    )


async def release_hold(db: AsyncSession, hold_id: str, user_id: str) -> Hold:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    stmt = select(Hold).where(Hold.id == hold_id, Hold.user_id == user_id)
    if not settings.using_sqlite:
        stmt = stmt.with_for_update()
    hold = (await db.execute(stmt)).scalar_one_or_none()
    if hold is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hold not found.")

    if hold.status == "ACTIVE":
        async def _release_slot():
            s_stmt = select(Slot).where(Slot.id == hold.slot_id)
            if not settings.using_sqlite:
                s_stmt = s_stmt.with_for_update()
            slot = (await db.execute(s_stmt)).scalar_one_or_none()
            exp_utc = hold.expires_at if hold.expires_at.tzinfo else hold.expires_at.replace(tzinfo=timezone.utc)
            hold.status = "EXPIRED" if exp_utc <= now else "RELEASED"
            if slot is not None:
                slot.held_count = max(0, slot.held_count - 1)
            await db.commit()
            await db.refresh(hold)

        if settings.using_sqlite:
            async with _get_slot_lock(hold.slot_id):
                await _release_slot()
        else:
            await _release_slot()
    return hold
