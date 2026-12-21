# BreakBite 2.0 — Product Requirements Document

> **Product:** BreakBite 2.0 — Smart Break-Time Food Access (Proposed Swiggy-integrated Feasibility Layer)
> **Source of truth:** Latest revised 5-slide presentation + Master Prompt
> **Status date:** 2026-12-21

---

## Requirement Classification Legend

- **CONFIRMED**: Explicitly mandated core product requirement from the revised proposal.
- **PROPOSED**: Feature/target to validate during controlled pilot (not proven achieved).
- **RESEARCH**: Directional primary research or verified external ecosystem finding.
- **ASSUMPTION**: Illustrative financial or timing assumption requiring pilot measurement.
- **EXTERNAL_DEP**: External Swiggy / campus / partner integration dependency.
- **SIMULATION**: Prototype-only simulated capability (explicitly labelled `SIMULATED`).
- **FUTURE**: Post-pilot enhancement deferred beyond MVP.

---

## 1. Confirmed Requirements

| ID | Category | Requirement |
|---|---|---|
| REQ-BP-01 | Break-Pulse | Student selects campus, pickup point, and break start/end window (`HH:MM`). |
| REQ-BP-02 | Break-Pulse | Support optional Early Reserve and last-minute Quick-Pick without forcing pre-order. |
| REQ-BP-03 | Break-Pulse | Full payable price (item + delivery + platform − discount) visible before checkout confirmation. |
| REQ-BP-04 | Break-Pulse | Budget-disciplined quick-prep menu (`≤₹100` item cap in pilot menu). |
| REQ-BC-01 | BreakClock | Deterministic formula: `Latest Safe Order Time = Target Handover − P90 Prep − P90 Route − Staging − Safety Margin`. Zero LLM dependency. |
| REQ-BC-02 | BreakClock | Per-item timing breakdown, live countdown/remaining window, and explicit `FEASIBLE` / `INFEASIBLE` / `WITHHELD` status. |
| REQ-BC-03 | BreakClock | Automatically hide/suppress items failing the cutoff (with toggle to inspect why hidden) and suggest next feasible break slot. |
| REQ-BC-04 | BreakClock | Missing critical timing input (`prep`, `route`, `staging`, or `margin`) blocks the timed offer—never invent estimates. |
| REQ-BC-05 | BreakClock | Thin-sample suppression: items below minimum observed prep sample count (default `5`) are withheld rather than guessed. |
| REQ-AS-01 | Auto-Slot | `Feasible Capacity = min(kitchen, route, pickup, time, safety) − active holds − confirmed`. Expose limiting bottleneck factor. |
| REQ-AS-02 | Auto-Slot | Atomic internal slot hold creation with TTL expiry, manual release, duplicate-hold prevention, capacity decrement, and restoration on expiry/release. |
| REQ-AS-03 | Auto-Slot | Zero overselling under concurrent hold attempts. |
| REQ-AS-04 | Auto-Slot | Explicitly label internal slot holds as **not** reserving a live kitchen or rider. |
| REQ-WP-01 | Wave Pickup | Enforce Mode A→D fallback ladder: Mode A (written campus approval), Mode B (verified external delivery point — **default launch mode**), Mode C (prototype-only simulation), Mode D (no timed promise). |
| REQ-WP-02 | Wave Pickup | Missing required inputs or campus disapproval suspends Mode A / timed promise automatically. |
| REQ-WP-03 | Wave Pickup | MCP checkout timeout creates `UNKNOWN` state; reconcile order history before any retry to prevent double placement. |
| REQ-WP-04 | Wave Pickup | Explicit student consent and idempotency key mandatory at checkout. |
| REQ-UX-01 | UI/UX | Swiggy-inspired visual system (`#FC8019` primary orange, `#282C3F` deep navy, `#FFFFFF` surfaces, green/red/amber semantic tones) — explicitly NOT an official Swiggy app. |
| REQ-UX-02 | UI/UX | Mobile-first responsive experience across student, partner, gate, recovery, and admin screens with persistent client/server state. |
| REQ-AN-01 | Analytics | Track net-new vs shifted orders, ready-before-break rate (`≥90%` labelled as proposed pilot threshold), median & P90 minutes recovered, all-in cost, contribution delta, partner utilization, feasibility failures/suppressions, and missed handovers. |
| REQ-AN-02 | Financial | Separate GMV / gross order value from net platform revenue; label illustrative `₹40 / ₹12 / ₹3.50 / ₹2.50 / ~₹22` and `₹72 ÷ 6` as assumptions; separate `₹15k–₹25k` pilot setup cost from per-order economics. |

## 2. Proposed Features (To Validate in Pilot)
- **PROP-01**: `≥90%` ready-before-break threshold (agreed with ops pre-pilot — NOT yet measured).
- **PROP-02**: 3–5 fast-prep SKUs per restaurant partner to validate prep predictability.
- **PROP-03**: 20–30 order controlled feasibility pilot (Weeks 3–4) across matched windows with timestamped order/ready/handover logs.
- **PROP-04**: Positive contribution delta vs Eco Saver and normal delivery before scaling.

## 3. Research Findings (Directional Only)
- **RES-01**: `n=55` self-reported survey (Dec 4–7, 2026; 38 Sri Eshwar, 17 other; 54/55 years 2–3).
- **RES-02**: `50/55` breaks ≤20 min; `39/55` delay/class-timing risk; `49/55` spend ≤₹100; `33/55` canteen baseline; `17/55` skip food; `38/55` intent 4–5/5; `22/55` pickup location top deterrent; `20/55` votes for break-timed access.
- **RES-03**: Existing Swiggy products (Bolt, Eco Saver, ₹99 Store, Student Rewards, Swiggy for Work, Scheduled Ordering) must be benchmarked fairly rather than mischaracterized.

## 4. Financial Assumptions (Unverified Planning Inputs)
- **ASM-01**: Illustrative `₹40` contribution base / order value example (not Swiggy actual revenue).
- **ASM-02**: `₹72` wave rider payout ÷ `6` orders = `₹12/order` assumed rider cost.
- **ASM-03**: `₹3.50` payment/support/refunds + `₹2.50` incentive per order.
- **ASM-04**: `~₹22/order` modelled net-new contribution; `~₹0` (or delta vs baseline) when merely shifted.
- **ASM-05**: Pilot setup budget `₹15,000–₹25,000` (team cost, not student price) over ~60–80 pilot orders ≈ `₹200–₹300/order`.
- **ASM-06**: Baseline acquisition time `26 min` (illustrative campus queue + walk + wait assumption for demo; real pilot must time 3–5 breaks).

## 5. External Integration Dependencies
- **EXT-01**: Authenticated Swiggy Food MCP (`POST https://mcp.swiggy.com/food`, OAuth 2.1 + PKCE, Streamable HTTP JSON-RPC 2.0) — requires developer whitelisting & production access approval.
- **EXT-02**: Direct restaurant partner channel for KPT/prep-time telemetry, slot capacity confirmation, and timestamped ACKs (not part of documented Food MCP tools).
- **EXT-03**: Written campus / security approval for on-campus Mode A staging bay.
- **EXT-04**: Payment authorization beyond MCP COD/supported checkout flows.

## 6. Simulation-Only Functionality (Explicitly Labelled `SIMULATED`)
- **SIM-01**: `MockSwiggyMcpClient` for serviceability, discovery, menu, cart, coupons, checkout, tracking, and fault injection.
- **SIM-02**: Partner ACK console, stopwatch prep-time logging, and slot capacity edits (no live restaurant POS hook).
- **SIM-03**: Campus Gate rotating 60s signed QR + 6-digit OTP verification (no live campus gate/Swiggy rider app integration).
- **SIM-04**: SMS OTP login (`123456` demo code, no external SMS gateway).
- **SIM-05**: Demo IST Clock (`10:50`, `10:58`, `11:00`, `11:02`, custom) to test BreakClock windows anytime.
- **SIM-06**: 14-day seeded historical order dataset including net-new/shifted tags and suppressed-item telemetry.

## 7. Future Enhancements (Out of Scope for Prototype)
- Live OAuth 2.1 + PKCE login with Swiggy Builders Club production endpoint.
- Multi-campus onboarding portal and dynamic geo-polygon routing.
- Real POS webhook integration for restaurant KPT telemetry.
- Native push notifications / WhatsApp break-window reminders.
- Automated matched-control experiment randomization engine.
