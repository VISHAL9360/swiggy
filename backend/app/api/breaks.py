from datetime import datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import BreakWindow, Campus, Order, PickupPoint, Timetable, User
from app.services.recovery import resolve_operating_mode

IST = ZoneInfo("Asia/Kolkata")
router = APIRouter(prefix="/api/v1/breaks", tags=["breaks"])


def parse_reference_now_ist(at_time: Optional[str]) -> datetime:
    now_ist = datetime.now(IST)
    if at_time:
        try:
            hh, mm = map(int, at_time.strip().split(":"))
            return datetime.combine(now_ist.date(), time(hh, mm), tzinfo=IST)
        except Exception:
            pass
    return now_ist


@router.get("/next")
async def get_next_break(
    at_time: Optional[str] = Query(default=None, description="Optional simulated HH:MM clock override in IST"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    now_ist = parse_reference_now_ist(at_time)
    now_utc = now_ist.astimezone(timezone.utc)

    campus_id = current_user.campus_id
    campus = (
        await db.execute(
            select(Campus).where(Campus.id == campus_id) if campus_id else select(Campus)
        )
    ).scalars().first()
    if campus is None:
        return {"has_break": False, "breaks": [], "break_time_recovered_week_minutes": 0}

    tt = (
        await db.execute(select(Timetable).where(Timetable.user_id == current_user.id))
    ).scalar_one_or_none()

    bws: List[BreakWindow] = []
    if tt is not None:
        bws = list(
            (
                await db.execute(
                    select(BreakWindow)
                    .where(BreakWindow.timetable_id == tt.id, BreakWindow.is_active.is_(True))
                    .order_by(BreakWindow.start_time.asc())
                )
            )
            .scalars()
            .all()
        )
    if not bws:
        bws = list(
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

    pp = None
    if current_user.preferred_pickup_point_id:
        pp = (
            await db.execute(select(PickupPoint).where(PickupPoint.id == current_user.preferred_pickup_point_id))
        ).scalar_one_or_none()
    if pp is None:
        pp = (
            await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))
        ).scalars().first()

    mcp = get_swiggy_mcp_client()
    await mcp.check_serviceability(
        campus.code,
        pp.code if pp else "EXT-HWY",
        gate_restricted=campus.gate_restricted,
        external_serviceable=campus.external_serviceable,
        written_campus_approval=bool(getattr(campus, "written_campus_approval", False)),
    )
    mode_info = resolve_operating_mode(campus, pp)

    def build_break_card(bw: BreakWindow, target_date) -> Dict[str, Any]:
        hh, mm = map(int, bw.start_time.split(":"))
        eh, em = map(int, bw.end_time.split(":"))
        start_ist = datetime.combine(target_date, time(hh, mm), tzinfo=IST)
        end_ist = datetime.combine(target_date, time(eh, em), tzinfo=IST)
        early_open = start_ist - timedelta(minutes=bw.early_reserve_open_minutes)
        quick_open = start_ist - timedelta(minutes=bw.quick_pick_open_minutes)
        return {
            "id": bw.id,
            "label": bw.label,
            "start_time": bw.start_time,
            "end_time": bw.end_time,
            "target_handover_at": start_ist.astimezone(timezone.utc).isoformat(),
            "break_end_at": end_ist.astimezone(timezone.utc).isoformat(),
            "early_reserve_window": {
                "opens_at": early_open.astimezone(timezone.utc).isoformat(),
                "opens_hhmm": early_open.strftime("%H:%M"),
                "closes_hhmm": quick_open.strftime("%H:%M"),
                "is_open": early_open <= now_ist < start_ist,
            },
            "quick_pick_window": {
                "opens_at": quick_open.astimezone(timezone.utc).isoformat(),
                "opens_hhmm": quick_open.strftime("%H:%M"),
                "closes_hhmm": bw.start_time,
                "is_open": quick_open <= now_ist <= start_ist,
            },
            "seconds_to_break": max(0, int((start_ist - now_ist).total_seconds())),
        }

    candidates: List[Dict[str, Any]] = []
    for bw in bws:
        hh, mm = map(int, bw.start_time.split(":"))
        today_start = datetime.combine(now_ist.date(), time(hh, mm), tzinfo=IST)
        if today_start >= now_ist:
            candidates.append(build_break_card(bw, now_ist.date()))
        else:
            candidates.append(build_break_card(bw, now_ist.date() + timedelta(days=1)))

    candidates.sort(key=lambda x: x["target_handover_at"])
    next_break = candidates[0] if candidates else None

    # Today's breaks (for quick selection even if passed)
    today_breaks = [build_break_card(bw, now_ist.date()) for bw in bws]

    week_ago = now_utc - timedelta(days=7)
    recovered_week = (
        await db.execute(
            select(func.coalesce(func.sum(Order.break_time_recovered_minutes), 0)).where(
                Order.user_id == current_user.id,
                Order.status == "COLLECTED",
                Order.created_at >= week_ago,
            )
        )
    ).scalar_one()

    orders_week = (
        await db.execute(
            select(func.count(Order.id)).where(
                Order.user_id == current_user.id,
                Order.status == "COLLECTED",
                Order.created_at >= week_ago,
            )
        )
    ).scalar_one()

    return {
        "has_break": next_break is not None,
        "clock_mode": "SIMULATED" if at_time else "LIVE",
        "reference_now": now_utc.isoformat(),
        "reference_hhmm": now_ist.strftime("%H:%M"),
        "campus": {
            "id": campus.id,
            "name": campus.name,
            "code": campus.code,
            "preferred_pickup_point": PickupPointOut_dict(pp) if pp else None,
        },
        "operating_mode": mode_info,
        "next_break": next_break,
        "today_breaks": today_breaks,
        "break_time_recovered_week_minutes": int(recovered_week or 0),
        "collected_orders_week": int(orders_week or 0),
    }


def PickupPointOut_dict(pp: PickupPoint) -> Dict[str, Any]:
    return {
        "id": pp.id,
        "name": pp.name,
        "code": pp.code,
        "mode": pp.mode,
        "instructions": pp.instructions,
        "walk_minutes": pp.walk_minutes,
    }
