import json
import os
import random
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Dict, Optional, Set, Tuple
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, sign_handover_payload
from app.models.entities import (
    AckLog,
    BreakWindow,
    Campus,
    HandoverToken,
    Incident,
    KpiSnapshot,
    MenuItem,
    Order,
    OrderEvent,
    OrderItem,
    PickupPoint,
    Restaurant,
    Slot,
    Timetable,
    User,
)

IST = ZoneInfo("Asia/Kolkata")
_ENSURED_SLOTS_CACHE: Set[Tuple[str, date]] = set()


def invalidate_slot_ensure_cache() -> None:
    _ENSURED_SLOTS_CACHE.clear()


async def ensure_slots_for_date(
    db: AsyncSession,
    campus: Campus,
    target_date: date,
    now_utc: Optional[datetime] = None,
    force: bool = False,
) -> None:
    """Ensures slots exist for every active campus break window x active restaurant on target_date in 1 batched query."""
    cache_key = (campus.id, target_date)
    if not force and cache_key in _ENSURED_SLOTS_CACHE:
        return

    now_utc = now_utc or datetime.now(timezone.utc)
    bw_res = await db.execute(
        select(BreakWindow).where(
            BreakWindow.campus_id == campus.id,
            BreakWindow.timetable_id.is_(None),
            BreakWindow.is_active.is_(True),
        )
    )
    campus_breaks = list(bw_res.scalars().all())
    rest_res = await db.execute(
        select(Restaurant).where(Restaurant.campus_id == campus.id, Restaurant.is_active.is_(True))
    )
    restaurants = list(rest_res.scalars().all())
    pp_res = await db.execute(
        select(PickupPoint)
        .where(PickupPoint.campus_id == campus.id, PickupPoint.is_active.is_(True))
        .order_by(PickupPoint.mode.asc(), PickupPoint.walk_minutes.asc())
    )
    pickup_points = list(pp_res.scalars().all())
    if not pickup_points or not restaurants or not campus_breaks:
        return

    default_pp = next((p for p in pickup_points if p.mode == campus.serviceability_mode), None)
    if default_pp is None:
        default_pp = next((p for p in pickup_points if p.mode == "B"), pickup_points[0])

    existing_rows = (
        await db.execute(
            select(Slot.restaurant_id, Slot.break_window_id).where(
                Slot.campus_id == campus.id,
                Slot.slot_date == target_date,
            )
        )
    ).all()
    existing_keys: Set[Tuple[str, str]] = {(r[0], r[1]) for r in existing_rows}

    for bw in campus_breaks:
        hh, mm = map(int, bw.start_time.split(":"))
        local_dt = datetime.combine(target_date, time(hh, mm), tzinfo=IST)
        target_utc = local_dt.astimezone(timezone.utc)
        early_opens = target_utc - timedelta(minutes=bw.early_reserve_open_minutes)
        quick_opens = target_utc - timedelta(minutes=bw.quick_pick_open_minutes)

        for rest in restaurants:
            if (rest.id, bw.id) not in existing_keys:
                db.add(
                    Slot(
                        campus_id=campus.id,
                        restaurant_id=rest.id,
                        break_window_id=bw.id,
                        pickup_point_id=default_pp.id,
                        slot_date=target_date,
                        break_label=f"{bw.label} ({bw.start_time})",
                        target_handover_at=target_utc,
                        early_reserve_opens_at=early_opens,
                        quick_pick_opens_at=quick_opens,
                        kitchen_limit=8,
                        transport_limit=10,
                        pickup_limit=12,
                        time_limit=8,
                        safety_limit=8,
                        capacity=8,
                        held_count=0,
                        confirmed_count=0,
                        status="OPEN",
                        operating_mode=campus.serviceability_mode,
                    )
                )
    _ENSURED_SLOTS_CACHE.add(cache_key)


async def ensure_domain_role_users(db: AsyncSession, campus: Campus) -> None:
    """Idempotently ensures canonical domain role accounts exist for Student, Partner, Gate Staff, and Admin."""
    desired_emails = (
        "vishal@gmail.com",
        "vishal@partner.co",
        "vishal@gatestaff.co",
        "vishal@admin.co",
    )
    existing_emails = set(
        (await db.execute(select(User.email).where(User.email.in_(desired_emails)))).scalars().all()
    )
    if len(existing_emails) == len(desired_emails):
        return

    rest = (
        await db.execute(
            select(Restaurant).where(Restaurant.campus_id == campus.id, Restaurant.is_active.is_(True)).order_by(Restaurant.name.asc())
        )
    ).scalars().first()
    pickup_points = list(
        (
            await db.execute(
                select(PickupPoint).where(PickupPoint.campus_id == campus.id, PickupPoint.is_active.is_(True))
            )
        )
        .scalars()
        .all()
    )
    pp_ext = next((p for p in pickup_points if p.mode == "B"), pickup_points[0] if pickup_points else None)
    pp_gate = next((p for p in pickup_points if p.mode == "A"), pp_ext)

    seed_password = os.getenv("SEED_DEFAULT_PASSWORD", "BreakBite@123")
    pw_hash = hash_password(seed_password)

    candidates: Dict[str, User] = {
        "vishal@gmail.com": User(
            email="vishal@gmail.com",
            phone=None,
            full_name="Vishal (Student)",
            password_hash=pw_hash,
            role="STUDENT",
            campus_id=campus.id,
            preferred_pickup_point_id=pp_ext.id if pp_ext else None,
        ),
        "vishal@partner.co": User(
            email="vishal@partner.co",
            phone=None,
            full_name=f"Vishal ({rest.name if rest else 'Partner Kitchen'})",
            password_hash=pw_hash,
            role="RESTAURANT",
            campus_id=campus.id,
            restaurant_id=rest.id if rest else None,
        ),
        "vishal@gatestaff.co": User(
            email="vishal@gatestaff.co",
            phone=None,
            full_name="Vishal (Gate Staff)",
            password_hash=pw_hash,
            role="GATE_STAFF",
            campus_id=campus.id,
            preferred_pickup_point_id=pp_gate.id if pp_gate else None,
        ),
        "vishal@admin.co": User(
            email="vishal@admin.co",
            phone=None,
            full_name="Vishal (Admin)",
            password_hash=pw_hash,
            role="ADMIN",
            campus_id=campus.id,
        ),
    }

    for email, user in candidates.items():
        if email not in existing_emails:
            db.add(user)


async def seed_database(db: AsyncSession) -> None:
    """Idempotent seed script populating campus, pickup points, restaurants, SKUs, users, breaks, slots, and 14 days history."""
    existing_campus = (
        await db.execute(select(Campus).where(Campus.code == "SECE"))
    ).scalar_one_or_none()
    if existing_campus is not None:
        await ensure_domain_role_users(db, existing_campus)
        today_ist = datetime.now(IST).date()
        await ensure_slots_for_date(db, existing_campus, today_ist, force=True)
        await ensure_slots_for_date(db, existing_campus, today_ist + timedelta(days=1), force=True)
        await db.commit()
        return

    # 1. Campus — Launch defaults to Mode B until written campus approval unlocks Mode A!
    campus = Campus(
        name="Sri Eshwar College of Engineering",
        code="SECE",
        city="Coimbatore",
        serviceability_mode="B",
        written_campus_approval=False,
        gate_restricted=True,
        external_serviceable=True,
        simulation_allowed=True,
        baseline_break_minutes=26,
    )
    db.add(campus)
    await db.flush()

    # 2. Pickup Points (Modes A & B)
    pp_gate_a = PickupPoint(
        campus_id=campus.id,
        name="Main Gate Staging Bay A",
        code="GATE-A",
        mode="A",
        instructions="Opposite Security Gate 1, insulated orange BreakBite rack",
        walk_minutes=3,
        is_active=True,
        is_restricted=False,
    )
    pp_block_c = PickupPoint(
        campus_id=campus.id,
        name="Academic Block Courtyard",
        code="BLOCK-C",
        mode="A",
        instructions="Near Admin Fountain Gazebo, Bay 2 shelf",
        walk_minutes=2,
        is_active=True,
        is_restricted=False,
    )
    pp_ext_hwy = PickupPoint(
        campus_id=campus.id,
        name="East Highway Bus Stop (Mode B)",
        code="EXT-HWY",
        mode="B",
        instructions="External serviceable drop point outside Main Gate when campus entry is restricted",
        walk_minutes=5,
        is_active=True,
        is_restricted=False,
    )
    db.add_all([pp_gate_a, pp_block_c, pp_ext_hwy])
    await db.flush()

    # 3. Restaurants (2 partner restaurants)
    rest_spice = Restaurant(
        campus_id=campus.id,
        name="Campus Spice Express",
        cuisine="South Indian & Wraps",
        p90_travel_minutes=5,
        staging_minutes=2,
        safety_margin_minutes=2,
        is_active=True,
    )
    rest_bowl = Restaurant(
        campus_id=campus.id,
        name="Bowl & Roll Kitchen",
        cuisine="Rolls, Rice Cups & Coolers",
        p90_travel_minutes=5,
        staging_minutes=2,
        safety_margin_minutes=2,
        is_active=True,
    )
    db.add_all([rest_spice, rest_bowl])
    await db.flush()

    # 4. Menu Items (all <= Rs.100, demonstrating FEASIBLE, 19m INFEASIBLE, THIN SAMPLE, and MISSING DATA)
    spice_items = [
        MenuItem(
            restaurant_id=rest_spice.id,
            name="Crispy Veg Paneer Wrap",
            description="Toasted tortilla wrap with spiced paneer, mint mayo & crunchy slaw (6-min P90 prep).",
            price=Decimal("79.00"),
            category="Quick-Pick Wrap",
            is_veg=True,
            p50_prep_minutes=5,
            p90_prep_minutes=6,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([4.5, 5.0, 5.2, 5.8, 6.0]),
            telemetry_missing=False,
            image_url="/images/paneer-wrap.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_spice.id,
            name="Mini Masala Dosa Duo",
            description="2 crisp golden pocket dosas with gun-powder podi & fresh coconut chutney cup.",
            price=Decimal("65.00"),
            category="South Indian",
            is_veg=True,
            p50_prep_minutes=4,
            p90_prep_minutes=5,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([3.8, 4.0, 4.4, 4.9, 5.0]),
            telemetry_missing=False,
            image_url="/images/masala-dosa.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_spice.id,
            name="Filter Coffee & Bun Maska",
            description="Warm butter-toasted sweet bun paired with frothy steel-tumbler filter coffee.",
            price=Decimal("49.00"),
            category="Snack Combo",
            is_veg=True,
            p50_prep_minutes=3,
            p90_prep_minutes=4,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([2.8, 3.0, 3.4, 3.9, 4.0]),
            telemetry_missing=False,
            image_url="/images/filter-coffee-bun.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_spice.id,
            name="Slow-Dum Paneer Biryani Bowl",
            description="Artisanal dum biryani finished to order (19-min prep — hidden in short Quick-Pick).",
            price=Decimal("99.00"),
            category="Meals",
            is_veg=True,
            p50_prep_minutes=15,
            p90_prep_minutes=19,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([14.0, 15.0, 16.5, 18.0, 19.0]),
            telemetry_missing=False,
            image_url="/images/biryani-bowl.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_spice.id,
            name="Loaded Masala Fries Cup",
            description="New item (only 2 prep samples logged) — withheld by BreakClock until ≥5 samples confirm P90.",
            price=Decimal("59.00"),
            category="Snacks",
            is_veg=True,
            p50_prep_minutes=5,
            p90_prep_minutes=7,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([4.8, 6.2]),
            telemetry_missing=False,
            is_available=True,
        ),
    ]

    bowl_items = [
        MenuItem(
            restaurant_id=rest_bowl.id,
            name="Peri-Peri Chicken Roll",
            description="Char-grilled chicken strips rolled in flaky paratha with creamy peri-peri dip.",
            price=Decimal("89.00"),
            category="Quick-Pick Roll",
            is_veg=False,
            p50_prep_minutes=5,
            p90_prep_minutes=6,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([4.8, 5.0, 5.3, 5.9, 6.0]),
            telemetry_missing=False,
            image_url="/images/chicken-roll.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_bowl.id,
            name="Classic Egg & Cheese Frankie",
            description="Double-egg omelette wrap with cheddar melt & crisp pickled red onions.",
            price=Decimal("69.00"),
            category="Quick-Pick Roll",
            is_veg=False,
            p50_prep_minutes=4,
            p90_prep_minutes=5,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([3.5, 4.0, 4.3, 4.8, 5.0]),
            telemetry_missing=False,
            image_url="/images/egg-frankie.jpg",
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_bowl.id,
            name="Chilli Paneer Rice Cup",
            description="Grab-and-go fried rice cup topped with smoky Indo-Chinese chilli paneer.",
            price=Decimal("85.00"),
            category="Mini Bowls",
            is_veg=True,
            p50_prep_minutes=4,
            p90_prep_minutes=5,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([3.9, 4.1, 4.5, 4.9, 5.0]),
            telemetry_missing=False,
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_bowl.id,
            name="Chettinad Claypot Roast Meal",
            description="Slow-roasted spice curry with parotta (19-min prep — hidden in short Quick-Pick).",
            price=Decimal("98.00"),
            category="Meals",
            is_veg=False,
            p50_prep_minutes=16,
            p90_prep_minutes=19,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([15.0, 16.0, 17.5, 18.5, 19.0]),
            telemetry_missing=False,
            is_available=True,
        ),
        MenuItem(
            restaurant_id=rest_bowl.id,
            name="Seasonal Millet Sundal Cup",
            description="Awaiting partner prep telemetry — BreakClock suspends timed offer instead of guessing.",
            price=Decimal("45.00"),
            category="Snacks",
            is_veg=True,
            p50_prep_minutes=4,
            p90_prep_minutes=6,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_samples_json=json.dumps([]),
            telemetry_missing=True,
            is_available=True,
        ),
    ]
    db.add_all(spice_items + bowl_items)
    await db.flush()

    # 5. Demo Users for every role
    pw_hash = hash_password("BreakBite@123")
    u_student = User(
        email="ananya@sece.ac.in",
        phone="+919876543210",
        full_name="Ananya Krishnan",
        password_hash=pw_hash,
        role="STUDENT",
        campus_id=campus.id,
        preferred_pickup_point_id=pp_ext_hwy.id,
    )
    u_student2 = User(
        email="rohan@sece.ac.in",
        phone="+919876543211",
        full_name="Rohan Verma",
        password_hash=pw_hash,
        role="STUDENT",
        campus_id=campus.id,
        preferred_pickup_point_id=pp_block_c.id,
    )
    u_partner1 = User(
        email="spice@partner.breakbite.in",
        phone="+919876543220",
        full_name="Karthik (Campus Spice Express)",
        password_hash=pw_hash,
        role="RESTAURANT",
        campus_id=campus.id,
        restaurant_id=rest_spice.id,
    )
    u_partner2 = User(
        email="bowl@partner.breakbite.in",
        phone="+919876543221",
        full_name="Meera (Bowl & Roll Kitchen)",
        password_hash=pw_hash,
        role="RESTAURANT",
        campus_id=campus.id,
        restaurant_id=rest_bowl.id,
    )
    u_gate = User(
        email="gate@sece.ac.in",
        phone="+919876543230",
        full_name="Senthil Kumar (Gate Bay A)",
        password_hash=pw_hash,
        role="GATE_STAFF",
        campus_id=campus.id,
        preferred_pickup_point_id=pp_gate_a.id,
    )
    u_admin = User(
        email="admin@breakbite.in",
        phone="+919876543240",
        full_name="Aishwariya J (BreakBite Admin)",
        password_hash=pw_hash,
        role="ADMIN",
        campus_id=campus.id,
    )
    db.add_all([u_student, u_student2, u_partner1, u_partner2, u_gate, u_admin])
    await db.flush()

    # 6. Campus Break Windows (11:15 AM & 1:00 PM) + Student Timetables
    campus_bw_morning = BreakWindow(
        timetable_id=None,
        campus_id=campus.id,
        day_of_week=-1,
        label="Morning Break",
        start_time="11:15",
        end_time="11:30",
        early_reserve_open_minutes=180,
        quick_pick_open_minutes=20,
        is_active=True,
    )
    campus_bw_lunch = BreakWindow(
        timetable_id=None,
        campus_id=campus.id,
        day_of_week=-1,
        label="Lunch Break",
        start_time="13:00",
        end_time="13:20",
        early_reserve_open_minutes=240,
        quick_pick_open_minutes=20,
        is_active=True,
    )
    db.add_all([campus_bw_morning, campus_bw_lunch])
    await db.flush()

    for stu, pp in [(u_student, pp_ext_hwy), (u_student2, pp_ext_hwy)]:
        tt = Timetable(
            user_id=stu.id,
            campus_id=campus.id,
            preferred_pickup_point_id=pp.id,
            preferred_mode="AUTO",
        )
        db.add(tt)
        await db.flush()
        db.add_all(
            [
                BreakWindow(
                    timetable_id=tt.id,
                    campus_id=campus.id,
                    day_of_week=-1,
                    label="Morning Break",
                    start_time="11:15",
                    end_time="11:30",
                    early_reserve_open_minutes=180,
                    quick_pick_open_minutes=20,
                    is_active=True,
                ),
                BreakWindow(
                    timetable_id=tt.id,
                    campus_id=campus.id,
                    day_of_week=-1,
                    label="Lunch Break",
                    start_time="13:00",
                    end_time="13:20",
                    early_reserve_open_minutes=240,
                    quick_pick_open_minutes=20,
                    is_active=True,
                ),
            ]
        )

    # 7. Generate slots for today & tomorrow
    today_ist = datetime.now(IST).date()
    await ensure_slots_for_date(db, campus, today_ist)
    await ensure_slots_for_date(db, campus, today_ist + timedelta(days=1))
    await db.flush()

    # Fetch today's slots to wire 1 live staged/pending wave batch & 14 days of historical data
    today_slots = list(
        (await db.execute(select(Slot).where(Slot.slot_date == today_ist))).scalars().all()
    )
    spice_morning_slot = next(
        (s for s in today_slots if s.restaurant_id == rest_spice.id and "11:15" in s.break_label),
        today_slots[0],
    )
    bowl_morning_slot = next(
        (s for s in today_slots if s.restaurant_id == rest_bowl.id and "11:15" in s.break_label),
        today_slots[0],
    )

    now_utc = datetime.now(timezone.utc)

    # Seed 2 live wave orders for today so Partner ACK & Gate Verify have immediate live rows
    # Order A: Rohan's STAGED order at Main Gate Bay A (ready for Gate Staff QR/OTP verify demo!)
    staged_order = Order(
        order_number="BB-LIVE-101",
        user_id=u_student2.id,
        campus_id=campus.id,
        restaurant_id=rest_bowl.id,
        slot_id=bowl_morning_slot.id,
        pickup_point_id=pp_gate_a.id,
        idempotency_key="seed-live-staged-101",
        status="STAGED",
        subtotal=Decimal("89.00"),
        delivery_fee=Decimal("6.00"),
        platform_fee=Decimal("2.00"),
        discount=Decimal("4.00"),
        total_amount=Decimal("93.00"),
        consent_accepted=True,
        mcp_mode="SIMULATED",
        external_mcp_order_id="SWG-SIM-SEED101",
        operating_mode="B",
        order_classification="NET_NEW",
        eta_at=bowl_morning_slot.target_handover_at - timedelta(minutes=3),
        baseline_minutes=26,
        actual_minutes=5,
        break_time_recovered_minutes=21,
        created_at=now_utc - timedelta(minutes=12),
    )
    db.add(staged_order)
    await db.flush()
    db.add(
        OrderItem(
            order_id=staged_order.id,
            menu_item_id=bowl_items[0].id,
            item_name=bowl_items[0].name,
            quantity=1,
            unit_price=Decimal("89.00"),
            total_price=Decimal("89.00"),
        )
    )
    for st_from, st_to, role, note in [
        (None, "PLACED", "STUDENT", "Individual Wave checkout confirmed."),
        ("PLACED", "ACKED", "RESTAURANT", "Batch accepted by Bowl & Roll Kitchen."),
        ("ACKED", "PREPARING", "RESTAURANT", "Started preparation for 11:15 wave."),
        ("PREPARING", "READY", "RESTAURANT", "Packed and tagged for Main Gate Bay A."),
        ("READY", "STAGED", "GATE_STAFF", "Arrived at Main Gate Staging Bay A rack."),
    ]:
        db.add(
            OrderEvent(
                order_id=staged_order.id,
                from_status=st_from,
                to_status=st_to,
                actor_role=role,
                note=note,
            )
        )
    # Valid handover token (extended slightly for demo ease, rotates via API too)
    token_exp = now_utc + timedelta(minutes=2)
    payload_dict = {
        "order_id": staged_order.id,
        "order_number": staged_order.order_number,
        "pickup_point_id": pp_gate_a.id,
        "otp_code": "482910",
        "exp": int(token_exp.timestamp()),
        "nonce": "seed101",
    }
    sig = sign_handover_payload(payload_dict)
    db.add(
        HandoverToken(
            order_id=staged_order.id,
            pickup_point_id=pp_gate_a.id,
            otp_code="482910",
            qr_signature=sig,
            payload_json=json.dumps({"payload": payload_dict, "sig": sig}, separators=(",", ":")),
            expires_at=token_exp,
            is_used=False,
        )
    )
    bowl_morning_slot.confirmed_count += 1
    bowl_morning_slot.acked_at = now_utc - timedelta(minutes=10)

    # Order B: PLACED order waiting in Campus Spice Express ACK console
    placed_order = Order(
        order_number="BB-LIVE-102",
        user_id=u_student2.id,
        campus_id=campus.id,
        restaurant_id=rest_spice.id,
        slot_id=spice_morning_slot.id,
        pickup_point_id=pp_gate_a.id,
        idempotency_key="seed-live-placed-102",
        status="PLACED",
        subtotal=Decimal("79.00"),
        delivery_fee=Decimal("6.00"),
        platform_fee=Decimal("2.00"),
        discount=Decimal("4.00"),
        total_amount=Decimal("83.00"),
        consent_accepted=True,
        mcp_mode="SIMULATED",
        external_mcp_order_id="SWG-SIM-SEED102",
        operating_mode="B",
        order_classification="SHIFTED",
        eta_at=spice_morning_slot.target_handover_at - timedelta(minutes=3),
        baseline_minutes=26,
        actual_minutes=5,
        break_time_recovered_minutes=21,
        created_at=now_utc - timedelta(minutes=2),
    )
    db.add(placed_order)
    await db.flush()
    db.add(
        OrderItem(
            order_id=placed_order.id,
            menu_item_id=spice_items[0].id,
            item_name=spice_items[0].name,
            quantity=1,
            unit_price=Decimal("79.00"),
            total_price=Decimal("79.00"),
        )
    )
    db.add(
        OrderEvent(
            order_id=placed_order.id,
            from_status=None,
            to_status="PLACED",
            actor_role="STUDENT",
            note="Individual Wave checkout confirmed.",
        )
    )
    spice_morning_slot.confirmed_count += 1
    spice_morning_slot.first_order_at = now_utc
    # Give generous seeded deadline so it doesn't auto-close before partner reviews, while new orders get 3 min SLA
    spice_morning_slot.ack_deadline_at = now_utc + timedelta(minutes=45)

    # 8. Two weeks (14 days) of historical orders & KPI snapshots
    rng = random.Random(42)
    all_fast_items = spice_items[:3] + bowl_items[:3]

    for days_ago in range(14, 0, -1):
        hist_date = today_ist - timedelta(days=days_ago)
        wave_target_local = datetime.combine(hist_date, time(11, 15), tzinfo=IST)
        wave_target_utc = wave_target_local.astimezone(timezone.utc)

        hist_slot = Slot(
            campus_id=campus.id,
            restaurant_id=rest_spice.id if days_ago % 2 == 0 else rest_bowl.id,
            break_window_id=campus_bw_morning.id,
            pickup_point_id=pp_gate_a.id,
            slot_date=hist_date,
            break_label="Morning Break (11:15)",
            target_handover_at=wave_target_utc,
            early_reserve_opens_at=wave_target_utc - timedelta(minutes=180),
            quick_pick_opens_at=wave_target_utc - timedelta(minutes=20),
            kitchen_limit=8,
            transport_limit=10,
            pickup_limit=12,
            time_limit=8,
            safety_limit=8,
            capacity=8,
            held_count=0,
            confirmed_count=6,
            status="AUTO_CLOSED" if days_ago == 3 else "CLOSED",
            operating_mode="A",
            acked_at=wave_target_utc - timedelta(minutes=14) if days_ago != 3 else None,
            auto_closed_reason="Partner ACK window (3-min SLA) exceeded" if days_ago == 3 else None,
        )
        db.add(hist_slot)
        await db.flush()

        orders_in_day = rng.choice([5, 6, 6, 7])
        collected_count = 0
        ready_on_time_count = 0
        failed_count = 0
        recovered_list = []

        for idx in range(orders_in_day):
            chosen_item = rng.choice(all_fast_items)
            buyer = u_student if idx % 2 == 0 else u_student2
            is_failed = (days_ago == 5 and idx == 0) or (days_ago == 11 and idx == 1)
            late_handover = (days_ago == 7 and idx == 2)
            handover_delta = 1 if late_handover else rng.choice([-4, -3, -3, -2, -2])
            handover_ts = wave_target_utc + timedelta(minutes=handover_delta)
            walk_plus_handover = rng.choice([4, 5, 5, 6])
            recovered = 26 - walk_plus_handover

            status_val = "REFUNDED" if is_failed else "COLLECTED"
            if is_failed:
                failed_count += 1
            else:
                collected_count += 1
                recovered_list.append(recovered)
                if handover_ts <= wave_target_utc:
                    ready_on_time_count += 1

            ord_obj = Order(
                order_number=f"BB-{hist_date.strftime('%m%d')}-{idx + 1:02d}",
                user_id=buyer.id,
                campus_id=campus.id,
                restaurant_id=chosen_item.restaurant_id,
                slot_id=hist_slot.id,
                pickup_point_id=pp_gate_a.id if idx % 3 != 0 else pp_block_c.id,
                idempotency_key=f"seed-hist-{hist_date.isoformat()}-{idx}",
                status=status_val,
                subtotal=chosen_item.price,
                delivery_fee=Decimal("6.00"),
                platform_fee=Decimal("2.00"),
                discount=Decimal("4.00"),
                total_amount=chosen_item.price + Decimal("4.00"),
                consent_accepted=True,
                mcp_mode="SIMULATED",
                external_mcp_order_id=f"SWG-SIM-H{days_ago:02d}{idx}",
                operating_mode="B",
                order_classification="NET_NEW" if (idx + days_ago) % 3 != 0 else "SHIFTED",
                eta_at=wave_target_utc - timedelta(minutes=3),
                handover_at=None if is_failed else handover_ts,
                baseline_minutes=26,
                actual_minutes=walk_plus_handover,
                break_time_recovered_minutes=0 if is_failed else recovered,
                failure_reason="Student missed break handover window; auto-refunded." if is_failed else None,
                created_at=wave_target_utc - timedelta(minutes=16),
            )
            db.add(ord_obj)
            await db.flush()
            db.add(
                OrderItem(
                    order_id=ord_obj.id,
                    menu_item_id=chosen_item.id,
                    item_name=chosen_item.name,
                    quantity=1,
                    unit_price=chosen_item.price,
                    total_price=chosen_item.price,
                )
            )
            db.add(
                OrderEvent(
                    order_id=ord_obj.id,
                    from_status=None,
                    to_status=status_val,
                    actor_role="SYSTEM",
                    note=f"Seeded historical wave order ({status_val}).",
                    created_at=wave_target_utc - timedelta(minutes=16),
                )
            )

        ready_rate = round((ready_on_time_count / max(1, orders_in_day - failed_count)) * 100.0, 1)
        avg_rec = round(sum(recovered_list) / max(1, len(recovered_list)), 1)
        fail_rate = round((failed_count / orders_in_day) * 100.0, 1)

        db.add(
            KpiSnapshot(
                campus_id=campus.id,
                snapshot_date=hist_date,
                orders_per_wave=float(orders_in_day),
                ready_before_break_rate=ready_rate,
                capacity_oversells=0,
                avg_break_time_recovered=avg_rec,
                failed_handover_rate=fail_rate,
                total_orders=orders_in_day,
            )
        )

        if days_ago == 3:
            db.add(
                Incident(
                    campus_id=campus.id,
                    slot_id=hist_slot.id,
                    incident_type="SLOT_AUTO_CLOSED",
                    severity="WARN",
                    message="Partner missed 3-min ACK window on 11:15 wave; subsequent slots auto-closed safely.",
                    resolution_status="RESOLVED",
                    resolved_at=wave_target_utc,
                )
            )
        if days_ago == 2:
            db.add(
                Incident(
                    campus_id=campus.id,
                    slot_id=hist_slot.id,
                    incident_type="ORDER_UNKNOWN_RECONCILED",
                    severity="INFO",
                    message="Ambiguous Swiggy MCP timeout reconciled against order history; zero duplicate orders.",
                    resolution_status="RESOLVED",
                    resolved_at=wave_target_utc,
                )
            )

    await db.commit()
