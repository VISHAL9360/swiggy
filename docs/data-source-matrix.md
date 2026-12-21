# BreakBite 2.0 — Data Source & Truthfulness Matrix

> Classifies every metric, field, and workflow in the prototype so evaluators can immediately distinguish verified external specs, deterministic local logic, directional research, illustrative assumptions, and simulated telemetry.
> **Updated:** 2026-12-21

| Data Point / Domain | Source Classification | Live/Pilot Requirement | Fallback When Missing / Failed |
|---|---|---|---|
| Break start & end times | `USER INPUT` (Break-Pulse DB) | Student timetable or manual picker | Prompts user to set a break window |
| Demo Clock override (`10:50`, `10:58`, `11:00`, `11:02`) | `SIMULATED` (optional query param `at_time`) | Real IST clock in production | Clearly displays `SIMULATED CLOCK` pill vs `LIVE IST` |
| Serviceability & saved address | `SIMULATED` (`MockSwiggyMcpClient`) / `REAL MCP` (`get_addresses`) | OAuth 2.1 Swiggy Food MCP | Falls back to Mode C/D; never promises delivery |
| Written campus / gate approval | `INTERNAL DB` (`written_campus_approval=false` default) | Signed MoU from college admin | Defaults strictly to **Mode B** (external serviceable point) |
| Restaurant & menu catalog (`≤₹100` pilot filter) | `SIMULATED` seed / `REAL MCP` (`search_restaurants`, `get_restaurant_menu`) | Live MCP + partner SKU opt-in | Empty state if unavailable |
| Food photography (`frontend/public/images/*.png`) | `AI-GENERATED ILLUSTRATIVE` local assets | Real restaurant partner photos via storage upload | Bundled locally so zero broken external links |
| Item P50 / P90 prep minutes & sample list | `SIMULATED` partner telemetry (direct stopwatch logger) | Direct partner POS / KPT telemetry channel | `< 5` samples → **WITHHELD (thin-sample)**; missing → **WITHHELD (missing data)** |
| P90 route / travel minutes | `SIMULATED` illustrative assumption (`5 min`) | Historical rider telemetry for restaurant→bay | Missing → **WITHHELD (no timed promise)** |
| Staging & safety margin (`2 min` + `2 min`) | `ILLUSTRATIVE ASSUMPTION` (configurable per item/restaurant) | Measured during Weeks 3–4 pilot | Missing → **WITHHELD (no timed promise)** |
| BreakClock latest safe order time | `DETERMINISTIC LOGIC` (zero LLM) | Live verified timing inputs | `target − p90_prep − p90_route − staging − margin` |
| 5-factor slot capacity & limiting bottleneck | `INTERNAL DB` (`Auto-Slot`) / `SIMULATED` partner caps | Partner + ops confirmed caps | Cap `0` or missing ACK closes slot |
| Internal slot hold (2:00 TTL) | `INTERNAL DB` (`SELECT ... FOR UPDATE`) | Real reservation API if Swiggy adds it | Explicitly labelled: *internal hold only, never locks a live kitchen or rider* |
| Cart, coupon & payable total | `SIMULATED` / `REAL MCP` (`get_food_cart`, `apply_food_coupon`) | Live MCP bill refresh pre-checkout | Checkout blocked if consent unchecked |
| Order placement & tracking | `SIMULATED` / `REAL MCP` (`place_food_order`, `track_food_order`) | Authenticated MCP checkout + webhook/poll | Timeout → `UNKNOWN` + history reconciliation before retry |
| Partner ACK & 3-min SLA | `SIMULATED` (Partner console) | Direct partner app integration | Missing ACK auto-delays slot & auto-closes subsequent slots |
| Rotating 60s QR + 6-digit OTP handover | `SIMULATED` (HMAC-SHA256 local signing) | Approved campus SOP + Swiggy handover API | Not claimed as live integration; Mode B is default |
| Primary research stats (`n=55`, Dec 4–7, 2026) | `DIRECTIONAL SURVEY` (self-reported) | 8–10 interviews + real break timing in Weeks 1–2 | Always framed as directional, not paid demand |
| 14-day pilot order history & KPI snapshots | `SIMULATED` seeded demo dataset | Real Weeks 3–4 (20–30 order) pilot records | Clearly badged `SIMULATED DEMO DATA` on Admin Analytics |
| `≥90%` ready-before-break rate | `PROPOSED PILOT THRESHOLD` | Pre-pilot ops sign-off + timestamped pilot | Never presented as an achieved result |
| Unit economics (`₹40 / ₹12 / ₹3.50 / ₹2.50 / ~₹22`, `₹72 ÷ 6`) | `ILLUSTRATIVE ASSUMPTION` | Verified Swiggy finance + partner records | Sliders allow sensitivity testing; clearly separates GMV vs net revenue and net-new vs shifted |
| Pilot setup budget (`₹15k–₹25k` over 60–80 orders ≈ `₹200–₹300/ord`) | `PLANNING ESTIMATE` (team cost, not student price) | Actual pilot invoices | Kept strictly separate from per-order economics |
| Normal Solo / Eco Saver comparison ranges | `ILLUSTRATIVE ASSUMPTION` (inherited model benchmarks) | Matched-control pilot baseline measurement | Labelled illustrative; no advantage claimed until measured |
