import uuid
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.core.database import AsyncSessionLocal
from app.main import app
from app.models.entities import AckLog, HandoverToken, Hold, Order, OrderEvent, OrderItem, Slot


@pytest.mark.asyncio
async def test_e2e_1115_student_to_gate_collected():
    """
    End-to-end flow test:
    login -> quick-pick (11:00 check) -> hold -> order -> partner ACK -> partner ready -> QR/OTP -> gate verify -> collected.
    """
    transport = ASGITransport(app=app)
    created_order_id = None
    created_slot_id = None

    try:
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Student login
            stu_login = await client.post(
                "/api/v1/auth/login",
                json={"email": "ananya@sece.ac.in", "password": "BreakBite@123"},
                headers={"X-Bypass-RateLimit-Test": "1"},
            )
            assert stu_login.status_code == 200
            stu_headers = {"Authorization": f"Bearer {stu_login.json()['access_token']}", "X-Bypass-RateLimit-Test": "1"}

            # 2. Quick-Pick at 11:00 AM demo time
            menu_res = await client.get("/api/v1/menu/quick-pick?at_time=11:00", headers=stu_headers)
            assert menu_res.status_code == 200
            menu_data = menu_res.json()
            spice_rest = next(r for r in menu_data["restaurants"] if "Campus Spice" in r["name"])
            created_slot_id = spice_rest["slot"]["id"]

            wrap_item = next(i for i in spice_rest["items"] if "Paneer Wrap" in i["name"])
            biryani_item = next(i for i in spice_rest["items"] if "Biryani" in i["name"])
            assert wrap_item["feasible"] is True
            assert wrap_item["latest_safe_order_hhmm"] == "11:00"
            assert biryani_item["feasible"] is False

            # 3. Acquire atomic hold
            hold_res = await client.post(
                "/api/v1/holds",
                json={"slot_id": created_slot_id, "items": [{"menu_item_id": wrap_item["id"], "quantity": 1}]},
                headers=stu_headers,
            )
            assert hold_res.status_code == 200
            hold_id = hold_res.json()["id"]

            # 4. Checkout with consent & idempotency key
            order_res = await client.post(
                "/api/v1/orders",
                json={
                    "hold_id": hold_id,
                    "idempotency_key": f"e2e-{uuid.uuid4()}",
                    "consent_accepted": True,
                },
                headers=stu_headers,
            )
            assert order_res.status_code == 200
            order = order_res.json()
            created_order_id = order["id"]
            assert order["status"] == "PLACED"

            # 5. Partner login -> ACK slot -> Mark Ready
            part_login = await client.post(
                "/api/v1/auth/login",
                json={"email": "spice@partner.breakbite.in", "password": "BreakBite@123"},
                headers={"X-Bypass-RateLimit-Test": "1"},
            )
            assert part_login.status_code == 200
            part_headers = {"Authorization": f"Bearer {part_login.json()['access_token']}", "X-Bypass-RateLimit-Test": "1"}

            ack_res = await client.post(f"/api/v1/partner/slots/{created_slot_id}/ack", headers=part_headers)
            assert ack_res.status_code == 200

            ready_res = await client.post(f"/api/v1/partner/slots/{created_slot_id}/mark-ready", headers=part_headers)
            assert ready_res.status_code == 200

            # 6. Student gets rotating QR/OTP token
            tok_res = await client.get(f"/api/v1/orders/{created_order_id}/token", headers=stu_headers)
            assert tok_res.status_code == 200
            tok_data = tok_res.json()
            assert len(tok_data["otp_code"]) == 6

            # 7. Gate staff login & verify QR payload
            gate_login = await client.post(
                "/api/v1/auth/login",
                json={"email": "gate@sece.ac.in", "password": "BreakBite@123"},
                headers={"X-Bypass-RateLimit-Test": "1"},
            )
            assert gate_login.status_code == 200
            gate_headers = {"Authorization": f"Bearer {gate_login.json()['access_token']}", "X-Bypass-RateLimit-Test": "1"}

            verify_res = await client.post(
                "/api/v1/gate/verify",
                json={"qr_payload": tok_data["qr_payload"]},
                headers=gate_headers,
            )
            assert verify_res.status_code == 200
            v_data = verify_res.json()
            assert v_data["verified"] is True
            assert v_data["status"] == "COLLECTED"
            assert v_data["break_time_recovered_minutes"] > 0

            # Single-use token check: verifying again must fail with 409
            replay_res = await client.post(
                "/api/v1/gate/verify",
                json={"qr_payload": tok_data["qr_payload"]},
                headers=gate_headers,
            )
            assert replay_res.status_code == 409
    finally:
        # Cleanup E2E test order so seeded demo remains pristine and idempotent
        async with AsyncSessionLocal() as db:
            if created_order_id:
                await db.execute(delete(HandoverToken).where(HandoverToken.order_id == created_order_id))
                await db.execute(delete(OrderEvent).where(OrderEvent.order_id == created_order_id))
                await db.execute(delete(OrderItem).where(OrderItem.order_id == created_order_id))
                order_row = (await db.execute(select(Order).where(Order.id == created_order_id))).scalar_one_or_none()
                hold_id_to_del = order_row.hold_id if order_row else None
                await db.execute(delete(Order).where(Order.id == created_order_id))
                if hold_id_to_del:
                    await db.execute(delete(Hold).where(Hold.id == hold_id_to_del))
            if created_slot_id:
                await db.execute(delete(AckLog).where(AckLog.slot_id == created_slot_id))
                s = (await db.execute(select(Slot).where(Slot.id == created_slot_id))).scalar_one_or_none()
                if s:
                    s.confirmed_count = max(0, s.confirmed_count - 1)
                    s.acked_at = None
                    s.first_order_at = None
                    s.ack_deadline_at = None
                    s.status = "OPEN"
            live_102 = (await db.execute(select(Order).where(Order.order_number == "BB-LIVE-102"))).scalar_one_or_none()
            if live_102:
                live_102.status = "PLACED"
            await db.commit()
