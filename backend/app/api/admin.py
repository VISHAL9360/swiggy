import json
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.models.entities import KpiSnapshot, MenuItem, Order, Slot, User
from app.schemas.api import EconomicsRequest
from app.services.economics import calculate_unit_economics, compute_recovery_percentiles

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

PRIMARY_SURVEY_SUMMARY = {
    "sample_size": 55,
    "survey_period": "December 4–7, 2026",
    "campus_split": "38 Sri Eshwar College · 17 other colleges",
    "year_split": "54/55 in years 2–3",
    "is_directional": True,
    "caveat": (
        "Self-reported directional sample — establishes hypotheses to test, "
        "NOT proof of paid demand or completed pilot validation."
    ),
    "metrics": [
        {"label": "Breaks ≤ 20 minutes", "count": "50/55", "pct": 90.9},
        {"label": "Prefer spend ≤ ₹100 / meal", "count": "49/55", "pct": 89.1},
        {"label": "Delay / class-timing risk", "count": "39/55", "pct": 70.9},
        {"label": "Hypothetical use intent 4–5/5", "count": "38/55", "pct": 69.1},
        {"label": "Usually eat at college canteen", "count": "33/55", "pct": 60.0},
        {"label": "Pickup location top deterrent", "count": "22/55", "pct": 40.0},
        {"label": "Break-timed access top vote", "count": "20/55", "pct": 36.4},
        {"label": "Skip food until after class", "count": "17/55", "pct": 30.9},
    ],
}


@router.get("/analytics")
async def get_admin_analytics(
    current_user: User = Depends(require_roles("ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    snapshots = list(
        (await db.execute(select(KpiSnapshot).order_by(KpiSnapshot.snapshot_date.asc()))).scalars().all()
    )
    all_orders = list((await db.execute(select(Order))).scalars().all())
    all_slots = list((await db.execute(select(Slot))).scalars().all())
    all_items = list((await db.execute(select(MenuItem))).scalars().all())

    total_orders = len(all_orders)
    collected = [o for o in all_orders if o.status == "COLLECTED"]
    failed_or_refunded = [o for o in all_orders if o.status in ("FAILED", "REFUNDED")]
    net_new_orders = [o for o in all_orders if getattr(o, "order_classification", "NET_NEW") == "NET_NEW"]
    shifted_orders = [o for o in all_orders if getattr(o, "order_classification", "NET_NEW") == "SHIFTED"]
    active_orders = [o for o in all_orders if o.status in ("PLACED", "ACKED", "PREPARING", "READY", "STAGED", "UNKNOWN")]

    ready_on_time = 0
    slot_map = {s.id: s for s in all_slots}
    for o in collected:
        slot = slot_map.get(o.slot_id)
        if slot and o.handover_at:
            h_ts = o.handover_at if o.handover_at.tzinfo else o.handover_at.replace(tzinfo=timezone.utc)
            t_ts = slot.target_handover_at if slot.target_handover_at.tzinfo else slot.target_handover_at.replace(tzinfo=timezone.utc)
            if h_ts <= t_ts:
                ready_on_time += 1
        elif o.handover_at and o.eta_at:
            h_ts = o.handover_at if o.handover_at.tzinfo else o.handover_at.replace(tzinfo=timezone.utc)
            e_ts = o.eta_at if o.eta_at.tzinfo else o.eta_at.replace(tzinfo=timezone.utc)
            if h_ts <= e_ts:
                ready_on_time += 1

    ready_before_break_rate = round((ready_on_time / len(collected)) * 100.0, 1) if collected else 0.0
    recovery_stats = compute_recovery_percentiles(
        [o.break_time_recovered_minutes for o in collected]
    )
    failed_rate = round((len(failed_or_refunded) / total_orders) * 100.0, 1) if total_orders else 0.0

    capacity_oversells = sum(
        1 for s in all_slots if (s.held_count + s.confirmed_count) > s.capacity
    )
    slots_with_orders = [s for s in all_slots if s.confirmed_count > 0]
    orders_per_wave = (
        round(sum(s.confirmed_count for s in slots_with_orders) / len(slots_with_orders), 1)
        if slots_with_orders
        else 0.0
    )
    total_cap_active = sum(s.capacity for s in slots_with_orders)
    total_used_active = sum(s.confirmed_count + s.held_count for s in slots_with_orders)
    partner_utilization_pct = (
        round((total_used_active / total_cap_active) * 100.0, 1) if total_cap_active > 0 else 0.0
    )

    suppressed_slow = sum(1 for m in all_items if (m.p90_prep_minutes or 0) >= 15)
    suppressed_thin = sum(
        1 for m in all_items if len(json.loads(m.prep_samples_json or "[]")) < settings.MIN_PREP_SAMPLES
    )
    suppressed_missing = sum(1 for m in all_items if getattr(m, "telemetry_missing", False))

    gmv_total = round(sum(float(o.total_amount) for o in collected), 2)
    net_revenue_assumed = round(len(collected) * 40.0, 2)  # illustrative Rs.40/order assumption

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
        "is_simulated_data": True,
        "data_notice": (
            "All operational telemetry below comes from a SIMULATED seeded dataset (14-day demo). "
            "No live Swiggy pilot has been executed yet."
        ),
        "kpis": {
            "orders_per_wave": orders_per_wave,
            "active_orders_count": len(active_orders),
            "ready_before_break_rate": ready_before_break_rate,
            "ready_before_break_target": 90.0,
            "ready_before_break_target_label": "Proposed pilot threshold (not achieved result)",
            "capacity_oversells": capacity_oversells,
            "capacity_oversells_target": 0,
            "median_minutes_recovered": recovery_stats["median"],
            "p90_minutes_recovered": recovery_stats["p90"],
            "avg_break_time_recovered": recovery_stats["avg_reference"],
            "failed_handover_rate": failed_rate,
            "missed_handovers_count": len(failed_or_refunded),
            "total_orders": total_orders,
            "net_new_orders": len(net_new_orders),
            "shifted_orders": len(shifted_orders),
            "eligible_items_count": max(0, len(all_items) - (suppressed_slow + suppressed_thin + suppressed_missing)),
            "suppressed_items_count": suppressed_slow + suppressed_thin + suppressed_missing,
            "suppressed_breakdown": {
                "slow_prep_15m_plus": suppressed_slow,
                "thin_sample": suppressed_thin,
                "missing_telemetry": suppressed_missing,
            },
            "partner_utilization_pct": partner_utilization_pct,
            "gmv_total": gmv_total,
            "net_revenue_assumed_total": net_revenue_assumed,
        },
        "daily_series": daily_series,
        "status_breakdown": [{"status": st, "count": cnt} for st, cnt in sorted(status_counts.items())],
        "default_economics": calculate_unit_economics(),
        "survey_findings": PRIMARY_SURVEY_SUMMARY,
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
        gross_order_value=payload.gross_order_value,
        net_revenue_per_order=payload.net_revenue_per_order,
        wave_rider_payout=payload.wave_rider_payout,
        payment_support_per_order=payload.payment_support_per_order,
        incentive_per_order=payload.incentive_per_order,
        net_new_share_pct=payload.net_new_share_pct,
        baseline_contribution_per_order=payload.baseline_contribution_per_order,
        pilot_setup_cost=payload.pilot_setup_cost,
        pilot_total_orders=payload.pilot_total_orders,
    )
