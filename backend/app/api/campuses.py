from datetime import datetime, timedelta
import time as py_time
from typing import List, Tuple
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import BreakWindow, Campus, PickupPoint, Timetable, User
from app.schemas.api import (
    BreakWindowOut,
    CampusOut,
    PickupPointOut,
    TimetableOut,
    TimetableUpsertRequest,
)
from app.services.recovery import resolve_operating_mode
from app.services.seed_service import ensure_slots_for_date

IST = ZoneInfo("Asia/Kolkata")
router = APIRouter(prefix="/api/v1", tags=["campuses & timetable"])

_CAMPUS_CACHE: Tuple[float, List[CampusOut]] = (0.0, [])
_CAMPUS_CACHE_TTL_SEC = 60.0


@router.get("/campuses", response_model=List[CampusOut])
async def list_campuses(response: Response, db: AsyncSession = Depends(get_db)):
    global _CAMPUS_CACHE
    response.headers["Cache-Control"] = "public, max-age=60"
    now_mono = py_time.monotonic()
    if _CAMPUS_CACHE[1] and (now_mono - _CAMPUS_CACHE[0]) < _CAMPUS_CACHE_TTL_SEC:
        return _CAMPUS_CACHE[1]

    campuses = list(
        (await db.execute(select(Campus).options(selectinload(Campus.pickup_points)).order_by(Campus.name.asc())))
        .scalars()
        .all()
    )
    out: List[CampusOut] = []
    for c in campuses:
        default_pp = c.pickup_points[0] if c.pickup_points else None
        mode_info = resolve_operating_mode(c, default_pp)
        dto = CampusOut(
            id=c.id,
            name=c.name,
            code=c.code,
            city=c.city,
            serviceability_mode=c.serviceability_mode,
            written_campus_approval=bool(getattr(c, "written_campus_approval", False)),
            gate_restricted=c.gate_restricted,
            external_serviceable=c.external_serviceable,
            simulation_allowed=c.simulation_allowed,
            baseline_break_minutes=c.baseline_break_minutes,
            pickup_points=[PickupPointOut.model_validate(p) for p in c.pickup_points],
            effective_mode=mode_info["mode"],
            effective_mode_label=mode_info["label"],
            effective_mode_reason=mode_info["reason"],
        )
        out.append(dto)
    _CAMPUS_CACHE = (now_mono, out)
    return out


@router.get("/timetable", response_model=TimetableOut)
async def get_timetable(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    tt = (
        await db.execute(
            select(Timetable)
            .where(Timetable.user_id == current_user.id)
            .options(selectinload(Timetable.break_windows))
        )
    ).scalar_one_or_none()

    if tt is None:
        campus_id = current_user.campus_id
        if not campus_id:
            first_c = (await db.execute(select(Campus))).scalars().first()
            campus_id = first_c.id if first_c else ""
        campus_bws = list(
            (
                await db.execute(
                    select(BreakWindow).where(
                        BreakWindow.campus_id == campus_id,
                        BreakWindow.timetable_id.is_(None),
                        BreakWindow.is_active.is_(True),
                    )
                )
            )
            .scalars()
            .all()
        )
        return TimetableOut(
            id="default",
            user_id=current_user.id,
            campus_id=campus_id,
            preferred_pickup_point_id=current_user.preferred_pickup_point_id,
            preferred_mode="AUTO",
            break_windows=[BreakWindowOut.model_validate(bw) for bw in campus_bws],
        )

    return TimetableOut(
        id=tt.id,
        user_id=tt.user_id,
        campus_id=tt.campus_id,
        preferred_pickup_point_id=tt.preferred_pickup_point_id,
        preferred_mode=tt.preferred_mode,
        break_windows=[BreakWindowOut.model_validate(bw) for bw in tt.break_windows],
    )


@router.put("/timetable", response_model=TimetableOut)
async def upsert_timetable(
    payload: TimetableUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    campus = (await db.execute(select(Campus).where(Campus.id == payload.campus_id))).scalar_one_or_none()
    if campus is None:
        raise HTTPException(status_code=404, detail="Selected campus not found.")

    if payload.preferred_pickup_point_id:
        pp = (
            await db.execute(
                select(PickupPoint).where(
                    PickupPoint.id == payload.preferred_pickup_point_id,
                    PickupPoint.campus_id == campus.id,
                )
            )
        ).scalar_one_or_none()
        if pp is None:
            raise HTTPException(status_code=400, detail="Preferred pickup point does not belong to selected campus.")

    tt = (
        await db.execute(
            select(Timetable)
            .where(Timetable.user_id == current_user.id)
            .options(selectinload(Timetable.break_windows))
        )
    ).scalar_one_or_none()

    if tt is None:
        tt = Timetable(
            user_id=current_user.id,
            campus_id=campus.id,
            preferred_pickup_point_id=payload.preferred_pickup_point_id,
            preferred_mode=payload.preferred_mode,
        )
        db.add(tt)
        await db.flush()
    else:
        tt.campus_id = campus.id
        tt.preferred_pickup_point_id = payload.preferred_pickup_point_id
        tt.preferred_mode = payload.preferred_mode
        for old_bw in list(tt.break_windows):
            await db.delete(old_bw)
        await db.flush()

    current_user.campus_id = campus.id
    current_user.preferred_pickup_point_id = payload.preferred_pickup_point_id

    new_bws: List[BreakWindow] = []
    for bw_in in payload.break_windows:
        if bw_in.end_time <= bw_in.start_time:
            raise HTTPException(
                status_code=400,
                detail=f"Break '{bw_in.label}' end_time ({bw_in.end_time}) must be after start_time ({bw_in.start_time}).",
            )
        bw = BreakWindow(
            timetable_id=tt.id,
            campus_id=campus.id,
            day_of_week=bw_in.day_of_week,
            label=bw_in.label.strip(),
            start_time=bw_in.start_time,
            end_time=bw_in.end_time,
            early_reserve_open_minutes=bw_in.early_reserve_open_minutes,
            quick_pick_open_minutes=bw_in.quick_pick_open_minutes,
            is_active=bw_in.is_active,
        )
        db.add(bw)
        new_bws.append(bw)

        # Ensure a matching campus-level break window exists so slots can be scheduled for custom student breaks
        campus_bw = (
            await db.execute(
                select(BreakWindow).where(
                    BreakWindow.campus_id == campus.id,
                    BreakWindow.timetable_id.is_(None),
                    BreakWindow.start_time == bw_in.start_time,
                )
            )
        ).scalar_one_or_none()
        if campus_bw is None and bw_in.is_active:
            db.add(
                BreakWindow(
                    timetable_id=None,
                    campus_id=campus.id,
                    day_of_week=-1,
                    label=bw_in.label.strip(),
                    start_time=bw_in.start_time,
                    end_time=bw_in.end_time,
                    early_reserve_open_minutes=bw_in.early_reserve_open_minutes,
                    quick_pick_open_minutes=bw_in.quick_pick_open_minutes,
                    is_active=True,
                )
            )

    await db.flush()
    today_ist = datetime.now(IST).date()
    await ensure_slots_for_date(db, campus, today_ist)
    await ensure_slots_for_date(db, campus, today_ist + timedelta(days=1))
    await db.commit()

    refreshed = (
        await db.execute(
            select(Timetable)
            .where(Timetable.id == tt.id)
            .options(selectinload(Timetable.break_windows))
        )
    ).scalar_one()

    return TimetableOut(
        id=refreshed.id,
        user_id=refreshed.user_id,
        campus_id=refreshed.campus_id,
        preferred_pickup_point_id=refreshed.preferred_pickup_point_id,
        preferred_mode=refreshed.preferred_mode,
        break_windows=[BreakWindowOut.model_validate(b) for b in refreshed.break_windows],
    )
