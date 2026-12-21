import json
from datetime import datetime, timezone
from typing import Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.swiggy_mcp import MockSwiggyMcpClient, SwiggyMcpClient, get_swiggy_mcp_client
from app.core.config import get_settings
from app.core.websocket import ws_manager
from app.models.entities import AckLog, Campus, Incident, Order, OrderEvent, PickupPoint, Slot


def resolve_operating_mode(
    campus: Campus,
    pickup_point: Optional[PickupPoint] = None,
    slot_disabled: bool = False,
) -> Dict[str, str]:
    """
    Mode A (written campus / gate approval + authorised handover)
    -> Mode B (existing verified serviceable delivery point — DEFAULT operational mode)
    -> Mode C (prototype-only simulation)
    -> Mode D (no timed promise — slot disabled rather than overpromising)
    """
    written_approval = bool(getattr(campus, "written_campus_approval", False))

    if slot_disabled or campus.serviceability_mode == "D":
        return {
            "mode": "D",
            "label": "Mode D — No Timed Promise",
            "reason": "Timed offer suspended to prevent overpromising beyond safe break completion.",
        }
    if not campus.external_serviceable:
        if campus.simulation_allowed:
            return {
                "mode": "C",
                "label": "Mode C — Prototype Simulation",
                "reason": "External delivery unserviceable; prototype simulation only — no live timed promise.",
            }
        return {
            "mode": "D",
            "label": "Mode D — No Timed Promise",
            "reason": "External serviceability unavailable and simulation disabled.",
        }
    if not written_approval or campus.gate_restricted or (pickup_point is not None and pickup_point.is_restricted):
        reason = (
            "Default launch mode: awaiting written campus approval for Mode A pickup. Routing via verified external delivery point."
            if not written_approval
            else "Campus gate entry restricted; routed to verified external serviceable delivery point."
        )
        return {
            "mode": "B",
            "label": "Mode B — Verified External Point (Default)",
            "reason": reason,
        }
    return {
        "mode": "A",
        "label": "Mode A — Approved Campus Gate",
        "reason": "Written campus/gate approval recorded and external delivery serviceable (simulated in prototype).",
    }


async def run_auto_close_check(db: AsyncSession, now: Optional[datetime] = None) -> List[str]:
    """
    Auto-close rule: If a restaurant does not ACK a slot within the configurable window (default 3 min),
    mark the slot DELAYED and automatically close subsequent slots for that restaurant; log incidents & notify orders.
    """
    settings = get_settings()
    now = now or datetime.now(timezone.utc)
    stmt = select(Slot).where(
        Slot.status == "OPEN",
        Slot.first_order_at.is_not(None),
        Slot.acked_at.is_(None),
        Slot.ack_deadline_at.is_not(None),
        Slot.ack_deadline_at <= now,
    )
    if not settings.using_sqlite:
        stmt = stmt.with_for_update()
    overdue_slots = list((await db.execute(stmt)).scalars().all())
    affected_ids: List[str] = []

    for slot in overdue_slots:
        slot.status = "DELAYED"
        slot.auto_closed_reason = "Restaurant missed 3-minute ACK SLA; slot delayed and subsequent slots paused."
        affected_ids.append(slot.id)

        db.add(
            AckLog(
                slot_id=slot.id,
                restaurant_id=slot.restaurant_id,
                actor_id=None,
                action="AUTO_CLOSE_TIMEOUT",
                note="Partner did not ACK within SLA window.",
            )
        )
        db.add(
            Incident(
                campus_id=slot.campus_id,
                slot_id=slot.id,
                incident_type="SLOT_ACK_TIMEOUT",
                severity="CRITICAL",
                message=f"Slot {slot.break_label} missed partner ACK window; marked DELAYED and subsequent slots auto-closed.",
                resolution_status="OPEN",
                metadata_json=json.dumps({"target_handover_at": slot.target_handover_at.isoformat()}),
            )
        )

        sub_stmt = select(Slot).where(
            Slot.restaurant_id == slot.restaurant_id,
            Slot.slot_date == slot.slot_date,
            Slot.target_handover_at > slot.target_handover_at,
            Slot.status == "OPEN",
        )
        if not settings.using_sqlite:
            sub_stmt = sub_stmt.with_for_update()
        subsequent = list((await db.execute(sub_stmt)).scalars().all())
        for sub_slot in subsequent:
            sub_slot.status = "AUTO_CLOSED"
            sub_slot.auto_closed_reason = f"Auto-closed due to missed ACK on {slot.break_label}."
            affected_ids.append(sub_slot.id)
            db.add(
                Incident(
                    campus_id=sub_slot.campus_id,
                    slot_id=sub_slot.id,
                    incident_type="SLOT_AUTO_CLOSED",
                    severity="WARN",
                    message=f"Subsequent slot {sub_slot.break_label} auto-closed after upstream ACK delay.",
                    resolution_status="OPEN",
                    metadata_json=json.dumps({"trigger_slot_id": slot.id}),
                )
            )

        orders_res = await db.execute(
            select(Order).where(Order.slot_id == slot.id, Order.status.in_(["PLACED", "UNKNOWN"]))
        )
        for order in orders_res.scalars().all():
            db.add(
                OrderEvent(
                    order_id=order.id,
                    from_status=order.status,
                    to_status=order.status,
                    actor_role="SYSTEM",
                    note="Slot delayed due to restaurant ACK timeout. Shift to next wave or cancel for instant refund.",
                )
            )
            await ws_manager.broadcast(
                f"order:{order.id}",
                {
                    "type": "SLOT_DELAYED",
                    "order_id": order.id,
                    "slot_id": slot.id,
                    "message": "Partner missed ACK window. You can shift to the next break or cancel with refund.",
                },
            )

    if overdue_slots:
        await db.commit()
    return affected_ids


async def reconcile_unknown_orders(
    db: AsyncSession,
    mcp_client: Optional[SwiggyMcpClient] = None,
) -> int:
    """
    Reconciles orders stuck in UNKNOWN state (e.g., ambiguous Swiggy MCP timeout) against order history
    before any retry, guaranteeing we never double-place.
    """
    settings = get_settings()
    mcp_client = mcp_client or get_swiggy_mcp_client()
    stmt = select(Order).where(Order.status == "UNKNOWN")
    if not settings.using_sqlite:
        stmt = stmt.with_for_update()
    unknown_orders = list((await db.execute(stmt)).scalars().all())
    reconciled_count = 0

    for order in unknown_orders:
        found_downstream = False
        external_id = order.external_mcp_order_id

        if external_id:
            tracked = await mcp_client.track_order(external_id)
            found_downstream = bool(tracked.get("found"))
        elif isinstance(mcp_client, MockSwiggyMcpClient):
            rec = MockSwiggyMcpClient.lookup_by_idempotency(order.idempotency_key)
            if rec:
                found_downstream = True
                external_id = rec["external_order_id"]

        if found_downstream:
            order.status = "PLACED"
            order.external_mcp_order_id = external_id
            db.add(
                OrderEvent(
                    order_id=order.id,
                    from_status="UNKNOWN",
                    to_status="PLACED",
                    actor_role="SYSTEM",
                    note=f"Reconciled against MCP history ({external_id}); no duplicate placement.",
                )
            )
            db.add(
                Incident(
                    campus_id=order.campus_id,
                    slot_id=order.slot_id,
                    order_id=order.id,
                    incident_type="ORDER_UNKNOWN_RECONCILED",
                    severity="INFO",
                    message=f"Order {order.order_number} reconciled from UNKNOWN to PLACED ({external_id}).",
                    resolution_status="RESOLVED",
                    resolved_at=datetime.now(timezone.utc),
                    metadata_json=json.dumps({"external_order_id": external_id}),
                )
            )
            reconciled_count += 1
            await ws_manager.broadcast(
                f"order:{order.id}",
                {
                    "type": "ORDER_UPDATED",
                    "order_id": order.id,
                    "status": "PLACED",
                    "note": "Reconciled cleanly from UNKNOWN state.",
                },
            )
        else:
            order.status = "FAILED"
            order.failure_reason = "Ambiguous MCP checkout did not land downstream; marked FAILED and refunded."
            s_stmt = select(Slot).where(Slot.id == order.slot_id)
            if not settings.using_sqlite:
                s_stmt = s_stmt.with_for_update()
            slot = (await db.execute(s_stmt)).scalar_one_or_none()
            if slot is not None:
                slot.confirmed_count = max(0, slot.confirmed_count - 1)
            order.status = "REFUNDED"
            db.add(
                OrderEvent(
                    order_id=order.id,
                    from_status="UNKNOWN",
                    to_status="REFUNDED",
                    actor_role="SYSTEM",
                    note="Downstream order absent during reconciliation; auto-refunded and slot capacity released.",
                )
            )
            db.add(
                Incident(
                    campus_id=order.campus_id,
                    slot_id=order.slot_id,
                    order_id=order.id,
                    incident_type="ORDER_UNKNOWN_RECONCILED",
                    severity="WARN",
                    message=f"Order {order.order_number} absent downstream; transitioned UNKNOWN -> REFUNDED.",
                    resolution_status="RESOLVED",
                    resolved_at=datetime.now(timezone.utc),
                )
            )
            reconciled_count += 1
            await ws_manager.broadcast(
                f"order:{order.id}",
                {"type": "ORDER_UPDATED", "order_id": order.id, "status": "REFUNDED"},
            )

    if unknown_orders:
        await db.commit()
    return reconciled_count
