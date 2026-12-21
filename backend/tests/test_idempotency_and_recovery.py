from datetime import date, datetime, timedelta, timezone
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.core.database import AsyncSessionLocal
from app.main import app
from app.models.entities import Campus, Hold, Incident, MenuItem, Order, OrderEvent, OrderItem, PickupPoint, Restaurant, Slot
from app.services.recovery import reconcile_unknown_orders, resolve_operating_mode, run_auto_close_check


@pytest.mark.asyncio
async def test_idempotency_and_unknown_reconciliation():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_res = await client.post(
            "/api/v1/auth/login",
            json={"email": "ananya@sece.ac.in", "password": "BreakBite@123"},
            headers={"X-Bypass-RateLimit-Test": "1"},
        )
        assert login_res.status_code == 200
        token = login_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}", "X-Bypass-RateLimit-Test": "1"}

        # Create isolated test slot so we don't mutate live demo slots
        async with AsyncSessionLocal() as db:
            campus = (await db.execute(select(Campus).where(Campus.code == "SECE"))).scalar_one()
            rest = (await db.execute(select(Restaurant).where(Restaurant.campus_id == campus.id))).scalars().first()
            pp = (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))).scalars().first()
            mi = (await db.execute(select(MenuItem).where(MenuItem.restaurant_id == rest.id, MenuItem.p90_prep_minutes <= 6))).scalars().first()
            now = datetime.now(timezone.utc)
            slot = Slot(
                campus_id=campus.id,
                restaurant_id=rest.id,
                pickup_point_id=pp.id,
                slot_date=date(2099, 2, 1),
                break_label="Idempotency Test Wave",
                target_handover_at=now + timedelta(hours=3),
                early_reserve_opens_at=now - timedelta(hours=1),
                quick_pick_opens_at=now - timedelta(minutes=10),
                capacity=8,
                status="OPEN",
                operating_mode="A",
            )
            db.add(slot)
            await db.commit()
            slot_id = slot.id
            item_id = mi.id

        try:
            hold_res = await client.post(
                "/api/v1/holds",
                json={"slot_id": slot_id, "items": [{"menu_item_id": item_id, "quantity": 1}]},
                headers=headers,
            )
            assert hold_res.status_code == 200
            hold_id = hold_res.json()["id"]

            # Missing consent must be rejected
            no_consent = await client.post(
                "/api/v1/orders",
                json={
                    "hold_id": hold_id,
                    "idempotency_key": f"idem-{uuid.uuid4()}",
                    "consent_accepted": False,
                },
                headers=headers,
            )
            assert no_consent.status_code == 400

            # Simulate MCP timeout -> UNKNOWN order
            idem_key = f"idem-timeout-{uuid.uuid4()}"
            o_res_1 = await client.post(
                "/api/v1/orders",
                json={
                    "hold_id": hold_id,
                    "idempotency_key": idem_key,
                    "consent_accepted": True,
                    "simulate_mcp_timeout": True,
                },
                headers=headers,
            )
            assert o_res_1.status_code == 200
            o_data_1 = o_res_1.json()
            assert o_data_1["status"] == "UNKNOWN"

            # Replaying same idempotency_key returns exact same order (zero double-place!)
            o_res_2 = await client.post(
                "/api/v1/orders",
                json={
                    "hold_id": hold_id,
                    "idempotency_key": idem_key,
                    "consent_accepted": True,
                },
                headers=headers,
            )
            assert o_res_2.status_code == 200
            assert o_res_2.json()["id"] == o_data_1["id"]

            # Reconcile UNKNOWN order against MCP history -> PLACED
            async with AsyncSessionLocal() as db:
                reconciled = await reconcile_unknown_orders(db)
                assert reconciled >= 1
                refreshed = (await db.execute(select(Order).where(Order.id == o_data_1["id"]))).scalar_one()
                assert refreshed.status == "PLACED"
                assert refreshed.external_mcp_order_id is not None
        finally:
            async with AsyncSessionLocal() as db:
                orders = list((await db.execute(select(Order).where(Order.slot_id == slot_id))).scalars().all())
                for o in orders:
                    await db.execute(delete(Incident).where(Incident.order_id == o.id))
                    await db.execute(delete(OrderEvent).where(OrderEvent.order_id == o.id))
                    await db.execute(delete(OrderItem).where(OrderItem.order_id == o.id))
                await db.execute(delete(Order).where(Order.slot_id == slot_id))
                await db.execute(delete(Hold).where(Hold.slot_id == slot_id))
                await db.execute(delete(Slot).where(Slot.id == slot_id))
                await db.commit()


def test_operating_mode_ladder_a_to_d():
    campus = Campus(
        name="Test",
        code="T1",
        city="CBE",
        serviceability_mode="B",
        written_campus_approval=False,
        gate_restricted=False,
        external_serviceable=True,
        simulation_allowed=True,
    )
    # Without written campus approval, defaults to Mode B even if gate_restricted=False
    assert resolve_operating_mode(campus)["mode"] == "B"

    # Unlocking written approval enables Mode A
    campus.written_campus_approval = True
    assert resolve_operating_mode(campus)["mode"] == "A"

    campus.gate_restricted = True
    assert resolve_operating_mode(campus)["mode"] == "B"

    campus.external_serviceable = False
    assert resolve_operating_mode(campus)["mode"] == "C"

    campus.simulation_allowed = False
    assert resolve_operating_mode(campus)["mode"] == "D"


@pytest.mark.asyncio
async def test_auto_close_after_missing_ack():
    async with AsyncSessionLocal() as db:
        campus = (await db.execute(select(Campus).where(Campus.code == "SECE"))).scalar_one()
        rest = (await db.execute(select(Restaurant).where(Restaurant.campus_id == campus.id))).scalars().first()
        pp = (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))).scalars().first()
        now = datetime.now(timezone.utc)

        slot1 = Slot(
            campus_id=campus.id,
            restaurant_id=rest.id,
            pickup_point_id=pp.id,
            slot_date=date(2099, 3, 1),
            break_label="AutoClose Slot 1",
            target_handover_at=now + timedelta(hours=1),
            early_reserve_opens_at=now - timedelta(hours=1),
            quick_pick_opens_at=now - timedelta(minutes=10),
            capacity=8,
            status="OPEN",
            operating_mode="A",
            first_order_at=now - timedelta(minutes=4),
            ack_deadline_at=now - timedelta(minutes=1),
            acked_at=None,
        )
        slot2 = Slot(
            campus_id=campus.id,
            restaurant_id=rest.id,
            pickup_point_id=pp.id,
            slot_date=date(2099, 3, 1),
            break_label="AutoClose Slot 2",
            target_handover_at=now + timedelta(hours=2),
            early_reserve_opens_at=now - timedelta(hours=1),
            quick_pick_opens_at=now - timedelta(minutes=10),
            capacity=8,
            status="OPEN",
            operating_mode="A",
        )
        db.add_all([slot1, slot2])
        await db.commit()
        s1_id, s2_id = slot1.id, slot2.id

        try:
            affected = await run_auto_close_check(db, now=now)
            assert s1_id in affected
            assert s2_id in affected
            s1 = (await db.execute(select(Slot).where(Slot.id == s1_id))).scalar_one()
            s2 = (await db.execute(select(Slot).where(Slot.id == s2_id))).scalar_one()
            assert s1.status == "DELAYED"
            assert s2.status == "AUTO_CLOSED"
        finally:
            await db.execute(delete(Incident).where(Incident.slot_id.in_([s1_id, s2_id])))
            await db.execute(delete(Slot).where(Slot.id.in_([s1_id, s2_id])))
            await db.commit()
