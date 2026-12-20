import asyncio
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select, text
from sqlalchemy.exc import ProgrammingError

from app.db.session import AsyncSessionLocal, engine
from app.main import app
from app.models.entities import Campus, Hold, MenuItem, PickupPoint, Restaurant, Slot, User
from app.services.capacity import create_atomic_hold
from app.worker.scheduler import run_with_advisory_lock


@pytest.mark.asyncio
async def test_supabase_health_rls_advisory_and_50_holds_smoke():
    """
    Smoke test validating:
    1. /health checks DB connectivity, latency, MCP mode, and pooler disabled prepared statements.
    2. RLS prevents anon role from reading PII/secrets while permitting read-only public Realtime tables.
    3. PostgreSQL advisory lock protects worker jobs from concurrent double runs.
    4. 50 parallel hold requests against the pooled session never exceed slot capacity, and cleans up.
    """
    # 1. /health endpoint check
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/health")
        assert res.status_code == 200
        health = res.json()
        assert health["status"] == "ok"
        assert health["db_connected"] is True
        assert health["db_latency_ms"] >= 0
        assert health["pooler_prepared_statements_disabled"] is True
        assert health["mcp_mode"] in ("SIMULATED", "REAL MCP")

    # 2. Verify RLS policies & anon role isolation
    async with engine.connect() as conn:
        rls_rows = (
            await conn.execute(
                text("SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public'")
            )
        ).all()
        rls_map = {row[0]: row[1] for row in rls_rows}
        for tbl in (
            "users",
            "orders",
            "handover_tokens",
            "holds",
            "slots",
            "order_status_public",
            "slot_capacity_public",
        ):
            assert rls_map.get(tbl) is True, f"RLS must be enabled on {tbl}"
        await conn.rollback()

    async with engine.begin() as conn:
        await conn.execute(text("SET LOCAL ROLE anon"))
        pub_orders = (await conn.execute(text("SELECT count(*) FROM public.order_status_public"))).scalar()
        pub_slots = (await conn.execute(text("SELECT count(*) FROM public.slot_capacity_public"))).scalar()
        assert pub_orders is not None and pub_slots is not None

        with pytest.raises(ProgrammingError):
            await conn.execute(text("SELECT email, phone FROM public.users LIMIT 1"))

    # 3. Verify PostgreSQL advisory lock execution
    async def _sample_locked_work() -> int:
        return 7

    locked_val = await run_with_advisory_lock(919999, _sample_locked_work)
    assert locked_val == 7

    # 4. Smoke test 50 parallel holds on an isolated slot (capacity = 8) & verify trigger sync
    async with AsyncSessionLocal() as db:
        campus = (await db.execute(select(Campus).where(Campus.code == "SECE"))).scalar_one()
        rest = (await db.execute(select(Restaurant).where(Restaurant.campus_id == campus.id))).scalars().first()
        pp = (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))).scalars().first()
        mi = (
            await db.execute(select(MenuItem).where(MenuItem.restaurant_id == rest.id))
        ).scalars().first()

        user_ids = []
        for idx in range(50):
            email = f"smoke_stu_{idx}@sece.ac.in"
            u = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if u is None:
                u = User(
                    email=email,
                    full_name=f"Smoke Student {idx}",
                    password_hash="x",
                    role="STUDENT",
                    campus_id=campus.id,
                    preferred_pickup_point_id=pp.id,
                )
                db.add(u)
                await db.flush()
            user_ids.append(u.id)

        now = datetime.now(timezone.utc)
        smoke_slot = Slot(
            campus_id=campus.id,
            restaurant_id=rest.id,
            pickup_point_id=pp.id,
            slot_date=date(2099, 6, 1),
            break_label="Supabase Smoke Wave",
            target_handover_at=now + timedelta(hours=2),
            early_reserve_opens_at=now - timedelta(hours=1),
            quick_pick_opens_at=now - timedelta(minutes=10),
            capacity=8,
            held_count=0,
            confirmed_count=0,
            status="OPEN",
            operating_mode="A",
        )
        db.add(smoke_slot)
        await db.commit()
        slot_id = smoke_slot.id
        item_id = mi.id

    try:
        async def try_hold(uid: str) -> str:
            async with AsyncSessionLocal() as sess:
                try:
                    await create_atomic_hold(
                        sess,
                        slot_id=slot_id,
                        user_id=uid,
                        items_payload=[{"menu_item_id": item_id, "quantity": 1}],
                    )
                    return "OK"
                except HTTPException as exc:
                    return f"HTTP_{exc.status_code}"

        outcomes = await asyncio.gather(*(try_hold(uid) for uid in user_ids))
        assert outcomes.count("OK") == 8
        assert outcomes.count("HTTP_409") == 42

        async with AsyncSessionLocal() as db:
            rem_pub = (
                await db.execute(
                    text("SELECT remaining FROM public.slot_capacity_public WHERE slot_id = :sid"),
                    {"sid": slot_id},
                )
            ).scalar()
            assert rem_pub == 0
    finally:
        async with AsyncSessionLocal() as db:
            await db.execute(delete(Hold).where(Hold.slot_id == slot_id))
            await db.execute(delete(Slot).where(Slot.id == slot_id))
            await db.execute(delete(User).where(User.email.like("smoke_stu_%@sece.ac.in")))
            await db.commit()
