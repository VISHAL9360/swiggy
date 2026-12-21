import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.entities import AckLog, Campus, Incident, Order, PickupPoint, Restaurant, Slot, User
from app.schemas.api import CampusModeToggleRequest
from app.services.capacity import expire_all_stale_holds
from app.services.recovery import reconcile_unknown_orders, resolve_operating_mode, run_auto_close_check

router = APIRouter(prefix="/api/v1/recovery", tags=["recovery"])

MODE_LADDER = [
    {
        "mode": "A",
        "title": "Mode A — Written Campus / Gate Approval",
        "description": "Approved campus gate staging bay with SOP handover (simulated QR/OTP until live approval).",
    },
    {
        "mode": "B",
        "title": "Mode B — Verified External Delivery Point (Default)",
        "description": "Default launch operational mode using an existing verified, serviceable delivery point outside restricted campus gates.",
    },
    {
        "mode": "C",
        "title": "Mode C — Prototype-Only Simulation",
        "description": "External delivery unserviceable; prototype simulation only — never offers a live timed guarantee.",
    },
    {
        "mode": "D",
        "title": "Mode D — No Timed Promise",
        "description": "Timed offer suspended rather than risking mid-class arrival without a verified fulfilment path.",
    },
]


@router.get("/status")
async def get_recovery_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    campuses = list(
        (await db.execute(select(Campus).options(selectinload(Campus.pickup_points)))).scalars().all()
    )
    rest_map = {r.id: r.name for r in (await db.execute(select(Restaurant))).scalars().all()}

    campus_modes: List[Dict[str, Any]] = []
    for c in campuses:
        default_pp = c.pickup_points[0] if c.pickup_points else None
        mode_info = resolve_operating_mode(c, default_pp)
        campus_modes.append(
            {
                "id": c.id,
                "name": c.name,
                "code": c.code,
                "written_campus_approval": bool(getattr(c, "written_campus_approval", False)),
                "gate_restricted": c.gate_restricted,
                "external_serviceable": c.external_serviceable,
                "simulation_allowed": c.simulation_allowed,
                "serviceability_mode": c.serviceability_mode,
                "active_mode": mode_info["mode"],
                "active_label": mode_info["label"],
                "active_reason": mode_info["reason"],
                "pickup_points": [
                    {
                        "id": p.id,
                        "name": p.name,
                        "code": p.code,
                        "mode": p.mode,
                        "is_restricted": p.is_restricted,
                    }
                    for p in c.pickup_points
                ],
            }
        )

    delayed_slots = list(
        (
            await db.execute(
                select(Slot)
                .where(Slot.status.in_(["DELAYED", "AUTO_CLOSED", "CLOSED"]))
                .order_by(Slot.target_handover_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    unknown_orders = list(
        (await db.execute(select(Order).where(Order.status == "UNKNOWN").order_by(Order.created_at.desc())))
        .scalars()
        .all()
    )
    incidents = list(
        (await db.execute(select(Incident).order_by(Incident.created_at.desc()).limit(35))).scalars().all()
    )
    ack_logs = list(
        (await db.execute(select(AckLog).order_by(AckLog.created_at.desc()).limit(20))).scalars().all()
    )

    return {
        "ladder": MODE_LADDER,
        "campuses": campus_modes,
        "delayed_or_closed_slots": [
            {
                "id": s.id,
                "restaurant_name": rest_map.get(s.restaurant_id, "Restaurant"),
                "break_label": s.break_label,
                "slot_date": s.slot_date.isoformat(),
                "status": s.status,
                "confirmed_count": s.confirmed_count,
                "reason": s.auto_closed_reason or "Slot closed/delayed",
                "target_handover_at": s.target_handover_at.isoformat(),
            }
            for s in delayed_slots
        ],
        "unknown_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "idempotency_key": o.idempotency_key,
                "total_amount": float(o.total_amount),
                "failure_reason": o.failure_reason,
                "created_at": o.created_at.isoformat(),
            }
            for o in unknown_orders
        ],
        "incidents": [
            {
                "id": inc.id,
                "incident_type": inc.incident_type,
                "severity": inc.severity,
                "message": inc.message,
                "resolution_status": inc.resolution_status,
                "created_at": inc.created_at.isoformat(),
                "resolved_at": inc.resolved_at.isoformat() if inc.resolved_at else None,
            }
            for inc in incidents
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


@router.post("/reconcile")
async def run_recovery_jobs(
    current_user: User = Depends(require_roles("ADMIN", "RESTAURANT", "STUDENT")),
    db: AsyncSession = Depends(get_db),
):
    expired_holds = await expire_all_stale_holds(db)
    auto_closed_slots = await run_auto_close_check(db)
    reconciled_orders = await reconcile_unknown_orders(db)
    return {
        "expired_holds_released": expired_holds,
        "slots_auto_closed": len(auto_closed_slots),
        "unknown_orders_reconciled": reconciled_orders,
    }


@router.post("/campuses/{campus_id}/mode")
async def update_campus_operating_mode(
    campus_id: str,
    payload: CampusModeToggleRequest,
    current_user: User = Depends(require_roles("ADMIN")),
    db: AsyncSession = Depends(get_db),
):
    campus = (
        await db.execute(select(Campus).where(Campus.id == campus_id).options(selectinload(Campus.pickup_points)))
    ).scalar_one_or_none()
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found.")

    if payload.written_campus_approval is not None:
        campus.written_campus_approval = payload.written_campus_approval
    if payload.gate_restricted is not None:
        campus.gate_restricted = payload.gate_restricted
    if payload.external_serviceable is not None:
        campus.external_serviceable = payload.external_serviceable
    if payload.simulation_allowed is not None:
        campus.simulation_allowed = payload.simulation_allowed
    if payload.serviceability_mode is not None:
        campus.serviceability_mode = payload.serviceability_mode
        if payload.serviceability_mode == "A":
            campus.written_campus_approval = True
            campus.gate_restricted = False
            campus.external_serviceable = True
        elif payload.serviceability_mode == "B":
            campus.written_campus_approval = False
            campus.gate_restricted = True
            campus.external_serviceable = True
        elif payload.serviceability_mode == "C":
            campus.external_serviceable = False
            campus.simulation_allowed = True
        elif payload.serviceability_mode == "D":
            campus.external_serviceable = False
            campus.simulation_allowed = False

    default_pp = campus.pickup_points[0] if campus.pickup_points else None
    mode_info = resolve_operating_mode(campus, default_pp)
    campus.serviceability_mode = mode_info["mode"]

    # Sync open slots for this campus
    slots = list(
        (await db.execute(select(Slot).where(Slot.campus_id == campus.id, Slot.status == "OPEN"))).scalars().all()
    )
    for s in slots:
        s.operating_mode = mode_info["mode"]

    db.add(
        Incident(
            campus_id=campus.id,
            incident_type="MODE_FALLBACK",
            severity="INFO" if mode_info["mode"] == "A" else "WARN",
            message=f"Campus {campus.code} transitioned to {mode_info['label']}: {mode_info['reason']}",
            resolution_status="RESOLVED",
            resolved_at=datetime.now(timezone.utc),
            metadata_json=json.dumps(mode_info),
        )
    )
    await db.commit()
    return mode_info


@router.post("/simulate-ack-timeout/{slot_id}")
async def simulate_ack_timeout(
    slot_id: str,
    current_user: User = Depends(require_roles("ADMIN", "RESTAURANT")),
    db: AsyncSession = Depends(get_db),
):
    """Demo helper: sets a slot's ACK deadline in the past and executes auto-close check immediately."""
    slot = (await db.execute(select(Slot).where(Slot.id == slot_id).with_for_update())).scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot not found.")

    now = datetime.now(timezone.utc)
    slot.status = "OPEN"
    slot.first_order_at = slot.first_order_at or (now - timedelta(minutes=4))
    slot.acked_at = None
    slot.ack_deadline_at = now - timedelta(seconds=15)
    await db.commit()

    affected = await run_auto_close_check(db, now=now)
    return {"triggered": True, "affected_slot_ids": affected}
