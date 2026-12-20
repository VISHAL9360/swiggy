from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.entities import KpiSnapshot, Order, Slot, User
from app.schemas.api import EconomicsRequest
from app.services.economics import calculate_unit_economics

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


@router.get("/analytics")
async def get_admin_analytics(
    current_user: User = Depends(require_roles("ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    snapshots = list(
        (await db.execute(select(KpiSnapshot).order_by(KpiSnapshot.snapshot_date.asc()))).scalars().all()
    )
    all_orders = list((await db.execute(select(Order))).scalars().all())
    all_slots = list((await db.execute(select(Slot))).scalars().all())

    total_orders = len(all_orders)
    collected = [o for o in all_orders if o.status == "COLLECTED"]
    failed_or_refunded = [o for o in all_orders if o.status in ("FAILED", "REFUNDED")]

    ready_on_time = 0
    slot_map = {s.id: s for s in all_slots}
    for o in collected:
        slot = slot_map.get(o.slot_id)
        if slot and o.handover_at and o.handover_at <= slot.target_handover_at:
            ready_on_time += 1
        elif o.handover_at and o.eta_at and o.handover_at <= o.eta_at:
            ready_on_time += 1

    ready_before_break_rate = round((ready_on_time / len(collected)) * 100.0, 1) if collected else 95.0
    avg_recovered = (
        round(sum(o.break_time_recovered_minutes for o in collected) / len(collected), 1)
        if collected
        else 21.0
    )
    failed_rate = round((len(failed_or_refunded) / total_orders) * 100.0, 1) if total_orders else 0.0

    # Compute capacity oversells strictly from DB invariant
    capacity_oversells = sum(
        1 for s in all_slots if (s.held_count + s.confirmed_count) > s.capacity
    )

    slots_with_orders = [s for s in all_slots if s.confirmed_count > 0]
    orders_per_wave = (
        round(sum(s.confirmed_count for s in slots_with_orders) / len(slots_with_orders), 1)
        if slots_with_orders
        else 6.0
    )

    status_counts = Counter(o.status for o in all_orders)
    daily_series: List[Dict[str, Any]] = [
        {
            "date": k.snapshot_date.isoformat(),
            "orders_per_wave": k.orders_per_wave,
            "ready_before_break_rate": k.ready_before_break_rate,
            "avg_break_time_recovered": k.avg_break_time_recovered,
            "failed_handover_rate": k.failed_handover_rate,
            "total_orders": k.total_orders,
            "capacity_oversells": k.capacity_oversells,
        }
        for k in snapshots
    ]

    return {
        "kpis": {
            "orders_per_wave": orders_per_wave,
            "ready_before_break_rate": ready_before_break_rate,
            "ready_before_break_target": 90.0,
            "capacity_oversells": capacity_oversells,
            "capacity_oversells_target": 0,
            "avg_break_time_recovered": avg_recovered,
            "failed_handover_rate": failed_rate,
            "total_orders": total_orders,
        },
        "daily_series": daily_series,
        "status_breakdown": [{"status": st, "count": cnt} for st, cnt in sorted(status_counts.items())],
        "default_economics": calculate_unit_economics(),
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/economics")
async def compute_economics(
    payload: EconomicsRequest,
    current_user: User = Depends(require_roles("ADMIN")),
):
    return calculate_unit_economics(
        wave_size=payload.wave_size,
        completion_rate_pct=payload.completion_rate_pct,
        net_revenue_per_order=payload.net_revenue_per_order,
        wave_rider_payout=payload.wave_rider_payout,
        payment_support_per_order=payload.payment_support_per_order,
        incentive_per_order=payload.incentive_per_order,
    )
