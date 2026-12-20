import asyncio
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, select

from app.core.database import AsyncSessionLocal
from app.models.entities import Campus, Hold, MenuItem, PickupPoint, Restaurant, Slot, User
from app.services.capacity import create_atomic_hold, expire_all_stale_holds


@pytest.mark.asyncio
async def test_50_parallel_holds_zero_oversells():
    """
    Concurrency test proving zero capacity oversells with 50 parallel requests
    against PostgreSQL SELECT ... FOR UPDATE on a slot with capacity=8.
    """
    async with AsyncSessionLocal() as db:
        campus = (await db.execute(select(Campus).where(Campus.code == "SECE"))).scalar_one()
        rest = (await db.execute(select(Restaurant).where(Restaurant.campus_id == campus.id))).scalars().first()
        pp = (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus.id))).scalars().first()
        menu_item = (
            await db.execute(
                select(MenuItem).where(MenuItem.restaurant_id == rest.id, MenuItem.p90_prep_minutes <= 6)
            )
        ).scalars().first()

        # Create 50 isolated test student users so each concurrent request is a distinct student
        test_users = []
        for idx in range(50):
            email = f"conc_test_{idx}@sece.ac.in"
            u = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if u is None:
                u = User(
                    email=email,
                    full_name=f"Conc Test {idx}",
                    password_hash="x",
                    role="STUDENT",
                    campus_id=campus.id,
                    preferred_pickup_point_id=pp.id,
                )
                db.add(u)
                await db.flush()
            test_users.append(u)

        now = datetime.now(timezone.utc)
        test_slot = Slot(
            campus_id=campus.id,
            restaurant_id=rest.id,
            pickup_point_id=pp.id,
            slot_date=date(2099, 1, 1),
            break_label="Concurrency Test Wave",
            target_handover_at=now + timedelta(hours=2),
            early_reserve_opens_at=now - timedelta(hours=1),
            quick_pick_opens_at=now - timedelta(minutes=10),
            kitchen_limit=8,
            transport_limit=10,
            pickup_limit=12,
            time_limit=8,
            safety_limit=8,
            capacity=8,
            held_count=0,
            confirmed_count=0,
            status="OPEN",
            operating_mode="A",
        )
        db.add(test_slot)
        await db.commit()
        slot_id = test_slot.id
        user_ids = [u.id for u in test_users]
        item_id = menu_item.id

    async def attempt_hold(uid: str) -> str:
        async with AsyncSessionLocal() as sess:
            try:
                await create_atomic_hold(
                    sess,
                    slot_id=slot_id,
                    user_id=uid,
                    items_payload=[{"menu_item_id": item_id, "quantity": 1}],
                )
                return "ACQUIRED"
            except HTTPException as exc:
                if exc.status_code == 409:
                    return "REJECTED_FULL"
                return f"ERR_{exc.status_code}"

    results = await asyncio.gather(*(attempt_hold(uid) for uid in user_ids))

    acquired = results.count("ACQUIRED")
    rejected = results.count("REJECTED_FULL")

    assert acquired == 8, f"Expected exactly 8 acquired holds, got {acquired}: {results}"
    assert rejected == 42, f"Expected 42 rejected requests, got {rejected}"

    async with AsyncSessionLocal() as db:
        locked_slot = (await db.execute(select(Slot).where(Slot.id == slot_id))).scalar_one()
        assert locked_slot.held_count == 8
        assert locked_slot.held_count + locked_slot.confirmed_count <= locked_slot.capacity

        # Verify hold expiry releases capacity
        future_now = datetime.now(timezone.utc) + timedelta(minutes=3)
        expired_count = await expire_all_stale_holds(db, now=future_now)
        assert expired_count >= 8

        await db.refresh(locked_slot)
        assert locked_slot.held_count == 0

        # Cleanup test slot & holds
        await db.execute(delete(Hold).where(Hold.slot_id == slot_id))
        await db.execute(delete(Slot).where(Slot.id == slot_id))
        await db.commit()
