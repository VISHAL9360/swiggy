export type UserRole = 'STUDENT' | 'RESTAURANT' | 'GATE_STAFF' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  phone?: string | null;
  full_name: string;
  role: UserRole;
  campus_id?: string | null;
  restaurant_id?: string | null;
  preferred_pickup_point_id?: string | null;
}

export interface PickupPoint {
  id: string;
  campus_id: string;
  name: string;
  code: string;
  mode: string;
  instructions: string;
  walk_minutes: number;
  is_active: boolean;
  is_restricted: boolean;
}

export interface Campus {
  id: string;
  name: string;
  code: string;
  city: string;
  serviceability_mode: string;
  written_campus_approval?: boolean;
  gate_restricted: boolean;
  external_serviceable: boolean;
  simulation_allowed: boolean;
  baseline_break_minutes: number;
  pickup_points: PickupPoint[];
  effective_mode?: string;
  effective_mode_label?: string;
  effective_mode_reason?: string;
}

export interface BreakWindow {
  id?: string;
  campus_id?: string;
  day_of_week: number;
  label: string;
  start_time: string;
  end_time: string;
  early_reserve_open_minutes: number;
  quick_pick_open_minutes: number;
  is_active: boolean;
}

export interface Timetable {
  id: string;
  user_id: string;
  campus_id: string;
  preferred_pickup_point_id?: string | null;
  preferred_mode: string;
  break_windows: BreakWindow[];
}

export interface BreakCard {
  id: string;
  label: string;
  start_time: string;
  end_time: string;
  target_handover_at: string;
  break_end_at: string;
  early_reserve_window: {
    opens_at: string;
    opens_hhmm: string;
    closes_hhmm: string;
    is_open: boolean;
  };
  quick_pick_window: {
    opens_at: string;
    opens_hhmm: string;
    closes_hhmm: string;
    is_open: boolean;
  };
  seconds_to_break: number;
}

export interface QuickPickItem {
  id: string;
  restaurant_id: string;
  name: string;
  description: string;
  price: number;
  estimated_payable_total?: number;
  estimated_delivery_fee?: number;
  estimated_platform_fee?: number;
  estimated_discount?: number;
  category: string;
  is_veg: boolean;
  image_url?: string | null;
  is_available: boolean;
  p50_prep_minutes: number;
  p90_prep_minutes: number | null;
  p90_travel_minutes: number | null;
  staging_minutes: number | null;
  margin_minutes: number | null;
  prep_samples?: number[];
  prep_sample_count?: number;
  min_required_samples?: number;
  telemetry_missing?: boolean;
  breakclock_status?:
    | 'FEASIBLE'
    | 'INFEASIBLE'
    | 'WITHHELD_THIN_SAMPLE'
    | 'WITHHELD_MISSING_DATA'
    | 'BLOCKED_MODE_D'
    | 'PAUSED';
  feasible: boolean;
  latest_safe_order_hhmm: string;
  latest_safe_order_at: string | null;
  total_required_minutes: number | null;
  minutes_remaining: number;
  reason: string;
  next_feasible_break?: {
    id: string;
    label: string;
    start_time: string;
    latest_safe_hhmm: string;
  } | null;
}

export interface QuickPickRestaurant {
  id: string;
  name: string;
  cuisine: string;
  slot: {
    id: string;
    break_label: string;
    target_handover_at: string;
    capacity: number;
    held_count: number;
    confirmed_count: number;
    remaining_capacity: number;
    limiting_factors?: string[];
    limiting_label?: string;
    capacity_factors?: {
      kitchen: number;
      route: number;
      pickup: number;
      time: number;
      safety: number;
    };
    status: string;
    operating_mode: string;
  };
  feasible_count: number;
  hidden_count: number;
  withheld_count?: number;
  items: QuickPickItem[];
}

export interface Hold {
  id: string;
  slot_id: string;
  user_id: string;
  restaurant_id: string;
  items: Array<{
    menu_item_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  discount: number;
  payable_total: number;
  hold_disclaimer?: string;
  status: 'ACTIVE' | 'CONVERTED' | 'EXPIRED' | 'RELEASED';
  expires_at: string;
  created_at: string;
}

export interface OrderItem {
  id: string;
  menu_item_id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface OrderEvent {
  id: string;
  from_status?: string | null;
  to_status: string;
  actor_role: string;
  note: string;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  student_name?: string | null;
  campus_id: string;
  restaurant_id: string;
  restaurant_name?: string | null;
  slot_id: string;
  pickup_point_id: string;
  pickup_point_name?: string | null;
  pickup_point_instructions?: string | null;
  idempotency_key: string;
  status: string;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  discount: number;
  total_amount: number;
  consent_accepted: boolean;
  mcp_mode: string;
  external_mcp_order_id?: string | null;
  operating_mode: string;
  order_classification?: 'NET_NEW' | 'SHIFTED';
  eta_at?: string | null;
  target_handover_at?: string | null;
  handover_at?: string | null;
  baseline_minutes: number;
  actual_minutes: number;
  break_time_recovered_minutes: number;
  failure_reason?: string | null;
  delay_recovery_choice?: string | null;
  slot_status?: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  events: OrderEvent[];
}

export interface HandoverTokenData {
  token_id: string;
  order_id: string;
  order_number: string;
  otp_code: string;
  qr_payload: string;
  expires_at: string;
  seconds_remaining: number;
  is_used: boolean;
  pickup_point_name: string;
}
