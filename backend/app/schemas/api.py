from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    phone: Optional[str] = None
    full_name: str
    role: str
    campus_id: Optional[str] = None
    restaurant_id: Optional[str] = None
    preferred_pickup_point_id: Optional[str] = None


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    role: str = Field(default="STUDENT")
    campus_id: Optional[str] = None


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str
    expected_role: Optional[str] = None


class OtpRequestPayload(BaseModel):
    phone: str = Field(min_length=10, max_length=20)


class OtpVerifyPayload(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    otp: str = Field(min_length=4, max_length=6)


class SupabaseExchangeRequest(BaseModel):
    access_token: str = Field(min_length=20, max_length=4096)
    role: Optional[str] = Field(default="STUDENT")


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class PickupPointOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    campus_id: str
    name: str
    code: str
    mode: str
    instructions: str
    walk_minutes: int
    is_active: bool
    is_restricted: bool


class CampusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    code: str
    city: str
    serviceability_mode: str
    written_campus_approval: bool = False
    gate_restricted: bool
    external_serviceable: bool
    simulation_allowed: bool
    baseline_break_minutes: int
    pickup_points: List[PickupPointOut] = []
    effective_mode: Optional[str] = None
    effective_mode_label: Optional[str] = None
    effective_mode_reason: Optional[str] = None


class BreakWindowIn(BaseModel):
    id: Optional[str] = None
    day_of_week: int = Field(default=-1, ge=-1, le=6)
    label: str = Field(min_length=2, max_length=80)
    start_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    early_reserve_open_minutes: int = Field(default=180, ge=15, le=720)
    quick_pick_open_minutes: int = Field(default=20, ge=5, le=60)
    is_active: bool = True


class BreakWindowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    campus_id: str
    day_of_week: int
    label: str
    start_time: str
    end_time: str
    early_reserve_open_minutes: int
    quick_pick_open_minutes: int
    is_active: bool


class TimetableUpsertRequest(BaseModel):
    campus_id: str
    preferred_pickup_point_id: Optional[str] = None
    preferred_mode: str = Field(default="AUTO")
    break_windows: List[BreakWindowIn]


class TimetableOut(BaseModel):
    id: str
    user_id: str
    campus_id: str
    preferred_pickup_point_id: Optional[str] = None
    preferred_mode: str
    break_windows: List[BreakWindowOut]


class HoldItemIn(BaseModel):
    menu_item_id: str
    quantity: int = Field(default=1, ge=1, le=5)


class HoldCreateRequest(BaseModel):
    slot_id: str
    items: List[HoldItemIn] = Field(min_length=1)
    prevent_duplicate: bool = False


class HoldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    slot_id: str
    user_id: str
    restaurant_id: str
    items: List[Dict[str, Any]] = []
    subtotal: float
    delivery_fee: float = 6.0
    platform_fee: float = 2.0
    discount: float = 4.0
    payable_total: float = 0.0
    hold_disclaimer: str = (
        "Internal BreakBite slot hold only — does NOT reserve a live kitchen or Swiggy rider."
    )
    status: str
    expires_at: datetime
    created_at: datetime


class OrderCreateRequest(BaseModel):
    hold_id: str
    pickup_point_id: Optional[str] = None
    idempotency_key: str = Field(min_length=6, max_length=120)
    consent_accepted: bool
    coupon_code: Optional[str] = None
    simulate_mcp_timeout: bool = False


class OrderEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    from_status: Optional[str] = None
    to_status: str
    actor_role: str
    note: str
    created_at: datetime


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    menu_item_id: str
    item_name: str
    quantity: int
    unit_price: float
    total_price: float


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    order_number: str
    user_id: str
    student_name: Optional[str] = None
    campus_id: str
    restaurant_id: str
    restaurant_name: Optional[str] = None
    slot_id: str
    pickup_point_id: str
    pickup_point_name: Optional[str] = None
    pickup_point_instructions: Optional[str] = None
    idempotency_key: str
    status: str
    subtotal: float
    delivery_fee: float
    platform_fee: float
    discount: float
    total_amount: float
    consent_accepted: bool
    mcp_mode: str
    external_mcp_order_id: Optional[str] = None
    operating_mode: str
    order_classification: str = "NET_NEW"
    eta_at: Optional[datetime] = None
    target_handover_at: Optional[datetime] = None
    handover_at: Optional[datetime] = None
    baseline_minutes: int
    actual_minutes: int
    break_time_recovered_minutes: int
    failure_reason: Optional[str] = None
    delay_recovery_choice: Optional[str] = None
    slot_status: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    items: List[OrderItemOut] = []
    events: List[OrderEventOut] = []


class DelayRecoveryChoiceRequest(BaseModel):
    choice: str = Field(pattern="^(SHIFT_NEXT|CANCEL_REFUND)$")


class MenuItemCreateUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=400)
    price: float = Field(gt=0, le=100)
    category: str = Field(default="Quick-Pick", max_length=60)
    is_veg: bool = True
    p50_prep_minutes: int = Field(ge=1, le=45)
    p90_prep_minutes: int = Field(ge=1, le=45)
    p90_travel_minutes: int = Field(default=5, ge=1, le=30)
    staging_minutes: int = Field(default=2, ge=0, le=15)
    margin_minutes: int = Field(default=2, ge=0, le=15)
    telemetry_missing: bool = False
    is_available: bool = True


class PrepLogRequest(BaseModel):
    observed_minutes: float = Field(gt=0.2, le=60.0)


class SlotLimitsUpdateRequest(BaseModel):
    kitchen_limit: int = Field(ge=0, le=50)
    transport_limit: int = Field(ge=0, le=50)
    pickup_limit: int = Field(ge=0, le=50)
    time_limit: int = Field(ge=0, le=50)
    safety_limit: int = Field(ge=0, le=50)
    status: Optional[str] = Field(default=None, pattern="^(OPEN|CLOSING|CLOSED)$")


class GateVerifyRequest(BaseModel):
    otp_code: Optional[str] = None
    qr_payload: Optional[str] = None
    order_id: Optional[str] = None


class GateFailRequest(BaseModel):
    order_id: str
    reason: str = Field(min_length=3, max_length=300)
    trigger_refund: bool = True


class EconomicsRequest(BaseModel):
    wave_size: int = Field(default=6, ge=1, le=20)
    completion_rate_pct: float = Field(default=100.0, ge=50.0, le=100.0)
    gross_order_value: float = Field(default=79.0, ge=20.0, le=300.0)
    net_revenue_per_order: float = Field(default=40.0, ge=5.0, le=150.0)
    wave_rider_payout: float = Field(default=72.0, ge=20.0, le=250.0)
    payment_support_per_order: float = Field(default=3.50, ge=0.0, le=30.0)
    incentive_per_order: float = Field(default=2.50, ge=0.0, le=30.0)
    net_new_share_pct: float = Field(default=100.0, ge=0.0, le=100.0)
    baseline_contribution_per_order: float = Field(default=22.0, ge=-20.0, le=80.0)
    pilot_setup_cost: float = Field(default=20000.0, ge=0.0, le=100000.0)
    pilot_total_orders: int = Field(default=70, ge=10, le=500)


class CampusModeToggleRequest(BaseModel):
    written_campus_approval: Optional[bool] = None
    gate_restricted: Optional[bool] = None
    external_serviceable: Optional[bool] = None
    simulation_allowed: Optional[bool] = None
    serviceability_mode: Optional[str] = Field(default=None, pattern="^(A|B|C|D)$")
