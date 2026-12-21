import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Campus(Base):
    __tablename__ = "campuses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    serviceability_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="B")
    written_campus_approval: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gate_restricted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    external_serviceable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    simulation_allowed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    baseline_break_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=26)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    pickup_points: Mapped[List["PickupPoint"]] = relationship(back_populates="campus", cascade="all, delete-orphan")
    restaurants: Mapped[List["Restaurant"]] = relationship(back_populates="campus", cascade="all, delete-orphan")


class PickupPoint(Base):
    __tablename__ = "pickup_points"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    mode: Mapped[str] = mapped_column(String(8), nullable=False, default="A")  # A, B, C, D
    instructions: Mapped[str] = mapped_column(Text, nullable=False, default="")
    walk_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_restricted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    campus: Mapped["Campus"] = relationship(back_populates="pickup_points")

    __table_args__ = (
        UniqueConstraint("campus_id", "code", name="uq_pickup_points_campus_code"),
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False, index=True)
    phone: Mapped[Optional[str]] = mapped_column(String(20), unique=True, nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False, default="STUDENT", index=True)
    campus_id: Mapped[Optional[str]] = mapped_column(ForeignKey("campuses.id", ondelete="SET NULL"), nullable=True)
    restaurant_id: Mapped[Optional[str]] = mapped_column(ForeignKey("restaurants.id", ondelete="SET NULL"), nullable=True)
    preferred_pickup_point_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("pickup_points.id", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Timetable(Base):
    __tablename__ = "timetables"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False)
    preferred_pickup_point_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("pickup_points.id", ondelete="SET NULL"), nullable=True
    )
    preferred_mode: Mapped[str] = mapped_column(String(16), nullable=False, default="AUTO")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    break_windows: Mapped[List["BreakWindow"]] = relationship(back_populates="timetable", cascade="all, delete-orphan")


class BreakWindow(Base):
    __tablename__ = "break_windows"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    timetable_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("timetables.id", ondelete="CASCADE"), nullable=True, index=True
    )
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False, default=-1)  # -1=Mon..Fri, 0..6=specific day
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    start_time: Mapped[str] = mapped_column(String(5), nullable=False)  # "HH:MM"
    end_time: Mapped[str] = mapped_column(String(5), nullable=False)    # "HH:MM"
    early_reserve_open_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=180)
    quick_pick_open_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    timetable: Mapped[Optional["Timetable"]] = relationship(back_populates="break_windows")


class Restaurant(Base):
    __tablename__ = "restaurants"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    cuisine: Mapped[str] = mapped_column(String(100), nullable=False, default="Fast Campus Bites")
    p90_travel_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    staging_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    safety_margin_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    campus: Mapped["Campus"] = relationship(back_populates="restaurants")
    menu_items: Mapped[List["MenuItem"]] = relationship(back_populates="restaurant", cascade="all, delete-orphan")


class MenuItem(Base):
    __tablename__ = "menu_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False, default="Quick-Pick")
    is_veg: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    p50_prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    p90_prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=6)
    p90_travel_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    staging_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    margin_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    prep_samples_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    telemetry_missing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    restaurant: Mapped["Restaurant"] = relationship(back_populates="menu_items")

    __table_args__ = (
        CheckConstraint("price > 0 AND price <= 100", name="ck_menu_items_price_le_100"),
        CheckConstraint("p50_prep_minutes >= 1 AND p90_prep_minutes >= p50_prep_minutes", name="ck_menu_items_prep_order"),
    )


class Slot(Base):
    __tablename__ = "slots"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    break_window_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("break_windows.id", ondelete="SET NULL"), nullable=True, index=True
    )
    pickup_point_id: Mapped[str] = mapped_column(ForeignKey("pickup_points.id", ondelete="CASCADE"), nullable=False)
    slot_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    break_label: Mapped[str] = mapped_column(String(80), nullable=False, default="Morning Break")
    target_handover_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    early_reserve_opens_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    quick_pick_opens_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    kitchen_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    transport_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    pickup_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    time_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    safety_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=8)

    held_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    confirmed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="OPEN", index=True)
    operating_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="B")
    first_order_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ack_deadline_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    acked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_closed_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("capacity >= 0", name="ck_slots_capacity_nonneg"),
        CheckConstraint("held_count >= 0 AND confirmed_count >= 0", name="ck_slots_counts_nonneg"),
        CheckConstraint("held_count + confirmed_count <= capacity", name="ck_slots_no_oversell"),
        Index("ix_slots_restaurant_date_target", "restaurant_id", "slot_date", "target_handover_at"),
    )


class Hold(Base):
    __tablename__ = "holds"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    slot_id: Mapped[str] = mapped_column(ForeignKey("slots.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False)
    items_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    subtotal: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE", index=True)  # ACTIVE, CONVERTED, EXPIRED, RELEASED
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index(
            "uq_holds_active_slot_user",
            "slot_id",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
            sqlite_where=text("status = 'ACTIVE'"),
        ),
    )


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_number: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    slot_id: Mapped[str] = mapped_column(ForeignKey("slots.id", ondelete="CASCADE"), nullable=False, index=True)
    hold_id: Mapped[Optional[str]] = mapped_column(ForeignKey("holds.id", ondelete="SET NULL"), nullable=True)
    pickup_point_id: Mapped[str] = mapped_column(ForeignKey("pickup_points.id", ondelete="CASCADE"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)

    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PLACED", index=True)
    subtotal: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("6.00"))
    platform_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("2.00"))
    discount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("4.00"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    consent_accepted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    mcp_mode: Mapped[str] = mapped_column(String(24), nullable=False, default="SIMULATED")
    external_mcp_order_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    operating_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="B")
    order_classification: Mapped[str] = mapped_column(String(16), nullable=False, default="NET_NEW")  # NET_NEW | SHIFTED

    eta_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    handover_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    baseline_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=26)
    actual_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    break_time_recovered_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=21)
    failure_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delay_recovery_choice: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    items: Mapped[List["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")
    events: Mapped[List["OrderEvent"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id: Mapped[str] = mapped_column(ForeignKey("menu_items.id", ondelete="RESTRICT"), nullable=False)
    item_name: Mapped[str] = mapped_column(String(140), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    order: Mapped["Order"] = relationship(back_populates="items")


class OrderEvent(Base):
    __tablename__ = "order_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    from_status: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    to_status: Mapped[str] = mapped_column(String(24), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(24), nullable=False, default="SYSTEM")
    actor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    order: Mapped["Order"] = relationship(back_populates="events")


class HandoverToken(Base):
    __tablename__ = "handover_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    pickup_point_id: Mapped[str] = mapped_column(ForeignKey("pickup_points.id", ondelete="CASCADE"), nullable=False)
    otp_code: Mapped[str] = mapped_column(String(6), nullable=False, index=True)
    qr_signature: Mapped[str] = mapped_column(String(128), nullable=False)
    payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    is_used: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AckLog(Base):
    __tablename__ = "ack_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    slot_id: Mapped[str] = mapped_column(ForeignKey("slots.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    action: Mapped[str] = mapped_column(String(32), nullable=False)  # ACK, REJECT, MARK_READY, AUTO_CLOSE_TIMEOUT
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    campus_id: Mapped[Optional[str]] = mapped_column(ForeignKey("campuses.id", ondelete="SET NULL"), nullable=True, index=True)
    slot_id: Mapped[Optional[str]] = mapped_column(ForeignKey("slots.id", ondelete="SET NULL"), nullable=True, index=True)
    order_id: Mapped[Optional[str]] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    incident_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="WARN")
    message: Mapped[str] = mapped_column(Text, nullable=False)
    resolution_status: Mapped[str] = mapped_column(String(24), nullable=False, default="OPEN")
    metadata_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class KpiSnapshot(Base):
    __tablename__ = "kpi_snapshots"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    campus_id: Mapped[str] = mapped_column(ForeignKey("campuses.id", ondelete="CASCADE"), nullable=False, index=True)
    snapshot_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    orders_per_wave: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    ready_before_break_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    capacity_oversells: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_break_time_recovered: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    failed_handover_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_orders: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("campus_id", "snapshot_date", name="uq_kpi_snapshots_campus_date"),
    )


class OrderStatusPublic(Base):
    """Minimal PII-free Realtime read-only table synced by Postgres triggers."""

    __tablename__ = "order_status_public"

    order_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("orders.id", ondelete="CASCADE"), primary_key=True
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SlotCapacityPublic(Base):
    """Minimal PII-free Realtime read-only table synced by Postgres triggers."""

    __tablename__ = "slot_capacity_public"

    slot_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("slots.id", ondelete="CASCADE"), primary_key=True
    )
    remaining: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="OPEN")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
