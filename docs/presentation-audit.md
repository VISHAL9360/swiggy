# BreakBite 2.0 — Presentation Audit (Latest Revised Deck)

> **Precedence rule:** The latest revised 5-slide BreakBite 2.0 presentation takes precedence over the older proposal and over any conflicting copy/defaults found in the inherited repository (`aishwariya192006/swiggy` at commit `19fc24d`).
> **Audit date:** 2026-12-21

---

## Slide-by-Slide Audit

### Slide 01 — Problem Statement, Campus Insight & Primary Research
- **Source scope:** `n=55` self-reported responses · **Dec 4–7, 2026** · 38 Sri Eshwar College; 17 other colleges · 54/55 in years 2–3 · **Directional sample** (not validated paid demand).
- **Exact reported figures:**
  - `50/55` (`90.9%`) have breaks ≤ 20 minutes.
  - `33/55` (`60.0%`) usually get food from the college canteen.
  - `17/55` (`30.9%`) skip food until after class.
  - `39/55` (`70.9%`) selected delivery delay / class-timing risk.
  - `49/55` (`89.1%`) prefer spending ≤ ₹100 per meal.
  - `38/55` (`69.1%`) rated hypothetical use intent 4–5/5.
  - `22/55` (`40.0%`) named pickup location as their top deterrent.
  - `20/55` votes for break-timed access (highest-ranked feature to test).
- **How research shapes scope:**
  1. Break-timed access (Early Reserve optional + Quick-Pick) is a *hypothesis to test*, not proven paid demand.
  2. Full-price budget discipline (`≤₹100`) requires upfront full payable total visibility and piloting 3–5 fast-prep SKUs.
  3. Permission-gated fulfilment: **Launch defaults to Mode B** (existing verified serviceable delivery point) until written campus approval unlocks Mode A pickup; otherwise suspend timed promise.
- **Discrepancy found in inherited repo:** Old `README.md` listed *"40.0% cite high fees on small solo orders"* and omitted the survey dates (`Dec 4–7, 2026`), campus split (`38 Sri Eshwar; 17 other`), year split (`54/55 in years 2–3`), and `20/55` feature-vote figure. Fixed across app copy, analytics insights, and README.

### Slide 02 — Proposed Solution & Architecture
- **Core thesis:** A pre-checkout feasibility layer—not another ETA. Unlike delivery batching or scheduled pre-orders, evaluates item-level feasibility at the moment of hunger using P90 prep, route, staging, safety margin, and verified capacity. **No feasible input, no timed promise.**
- **Four required mechanisms:**
  1. **Break-Pulse:** Student-set break start/end; optional Early Reserve; Quick-Pick only surfaces feasible items.
  2. **BreakClock:** `Latest Safe Order Time = Target Handover − P90 Prep − P90 Route − Staging − Safety Margin`. Deterministic, **no LLM**. Thin-sample items are withheld, not guessed.
  3. **Auto-Slot:** `Feasible Capacity = min(kitchen, route, pickup, time, safety) − live holds`. Weakest verified link governs promises.
  4. **Wave Pickup:** Safe fallback + recovery. On any failure, close slot or fall back to approved existing path—never assume rider dispatch or invent pickup zone.
- **MCP / Operating boundary:**
  - **Real MCP (when connected & tested):** Serviceability, restaurant/menu discovery, live availability, cart/coupon totals, supported checkout, order tracking.
  - **BreakBite logic:** Break-Pulse windowing, BreakClock cutoff fed by direct partner-data channel (not MCP), bounded slot capacity, exception states.
  - **Simulated / pilot-gated ops:** Partner ACK, custom rider dispatch, campus pickup/QR sit outside documented Food MCP tools.
- **Discrepancies found in inherited repo:**
  - `RealSwiggyMcpClient` posted to invented REST paths (`/check_serviceability`, `/checkout`, etc.) instead of Swiggy's documented Streamable HTTP JSON-RPC 2.0 endpoint (`https://mcp.swiggy.com/food`).
  - `breakclock.py` returned guessed defaults `(5, 6)` for empty samples and lacked missing-input and thin-sample suppression.
  - Frontend lacked a demo clock control (`at_time`), making the `11:00` scenario unusable outside that minute.

### Slide 03 — User Journey & Ecosystem Experience
- **Illustrative scenario (NOT measured):** Target handover `11:15 AM`.
  - Before `10:55`: No forced pre-order; Early Reserve optional; Quick-Pick appears when feasible.
  - `10:55`: Quick-Pick opens; BreakClock re-checks live prep, route, staging, capacity. Missing critical input blocks timed offer.
  - `10:58`: Internal hold created (reserves a slot, *never* a live kitchen or rider); Swiggy item + full payable total refresh before student confirms.
  - `11:15`: Target handover only through authorised, serviceable point. QR/token stays simulated until approved.
  - **Math check:** `6 prep + 5 route + 2 staging + 2 safety = 15 min required`. Latest safe order = `11:00 AM`. `10:58 AM` clears cutoff. An item requiring `19 min` prep (`28 min` total, or even `19 min` total vs `15 min` remaining) is hidden/marked infeasible and next feasible slot shown.
- **Operating mode fallback ladder:**
  - **Mode A:** Written campus / gate approval.
  - **Mode B:** Verified serviceable delivery point (**default operational launch mode**).
  - **Mode C:** Prototype-only simulation.
  - **Mode D:** No timed promise.
- **Discrepancy found in inherited repo:** Inherited DB seeded SECE directly as `Mode A` (`gate_restricted=False`) with no `written_campus_approval` flag. Updated to default to **Mode B** until written campus approval is explicitly enabled.

### Slide 04 — Business Impact & Unit Economics Hypothesis
- **North-star metric:** `Break Time Recovered per Student = baseline food-acquisition minutes − BreakBite food-acquisition minutes`.
- **Illustrative calculation (EVERY input an ASSUMPTION, not measured):**
  - `₹40` assumed net revenue/order contribution base (order value label in deck; distinctly separated from gross food GMV and actual Swiggy earnings)
  - `− ₹12` assumed rider payout (`₹72` wave payout ÷ `6` orders)
  - `− ₹3.50` assumed payment/support/refunds
  - `− ₹2.50` assumed launch incentive
  - `= ~₹22/order` modelled **net-new** contribution; **`~₹0` if merely shifted** (or delta vs baseline).
- **Reporting discipline:**
  - Report **median & P90** minutes recovered, **never** a blended average alone.
  - Separate **net-new completed orders** from **shifted orders**.
  - `Pilot impact = net-new × BreakBite contribution + shifted × contribution delta − setup cost`.
  - Benchmark vs **Eco Saver** and **normal delivery**—no advantage claimed until measured delta exists.
  - **`≥90%` ready-before-break rate** is a *proposed pilot threshold agreed with ops pre-pilot*, NOT an achieved result.
- **Discrepancy found in inherited repo:** Old `AdminAnalyticsPage.tsx` labelled wave contribution as *"Total Wave Profit"*, omitted net-new vs shifted split, omitted median/P90 minutes recovered, omitted GMV vs net revenue separation, omitted pilot setup costs, and displayed `≥90%` without clarifying it as a proposed pilot gate.

### Slide 05 — Execution Plan, Architecture & Risk Mitigation
- **Phased rollout:**
  - Weeks 1–2: Interview 8–10 students, time 3–5 real breaks, written site approval, serviceability check, partner confirmation of items/prep/caps.
  - Weeks 3–4: Controlled 20–30 order feasibility pilot across matched windows; timestamp order/ready/handover; log every miss; zero oversells; proposed ≥90% floor.
  - Weeks 5–8+: Add slots only after matched windows prove incremental orders, repeat usage, reliable handover, and positive fully-loaded contribution.
- **Pilot budget (planning estimate, team cost—NOT student price):** `₹15k–₹25k` (one-time QR/signage + hosting + launch incentive) over ~60–80 pilot orders ≈ `₹200–300/order`. Excludes rider payout & food subsidy. Student `≤₹100` meal price unaffected.
- **Top risks & guardrails:**
  - Campus permission / serviceability → Mode B fallback or suspend timed offer.
  - Partner capacity / cutoff risk → Missing ACK or timing input closes Quick-Pick; local hold never locks a live kitchen.
  - Economics / order integrity → Net-new separate from shifted; **MCP timeout becomes `UNKNOWN`**; reconcile order history before any retry.

---

## Five-Perspective Synthesis

| Perspective | Key Finding | Prototype Action |
|---|---|---|
| **A. Product Functionality** | Strength lies in four deterministic pre-checkout guardrails (Break-Pulse, BreakClock, Auto-Slot, Wave Pickup) + transparent price/timing cards. | Build all 4 modules end-to-end with interactive demo clock, thin-sample & missing-data states, Mode B default, and persistent holds/cart. |
| **B. Technical Feasibility** | Deterministic cutoff math + atomic row-locked holds work cleanly today. Real MCP provides discovery/cart/checkout/tracking; partner KPT/ACK/QR are outside MCP. | Keep zero-LLM BreakClock, `SELECT ... FOR UPDATE` capacity guard (with SQLite local fallback), idempotency + `UNKNOWN` reconciliation, honest MCP adapter. |
| **C. Business Viability** | Unit economics depend critically on net-new vs shifted share, wave fill rate (6 orders/wave), and ₹15k–₹25k setup amortization. | Expose transparent assumptions, separate GMV vs net revenue, net-new vs shifted simulator, median & P90 recovery metrics, and pilot budget card. |
| **D. Swiggy Ecosystem Integration** | Swiggy already offers Bolt (~10m hyperlocal), Eco Saver (batched discounts), ₹99 Store (budget meals), and Student Rewards. Differentiation must be break-window feasibility gating, not "fast food" or "cheap food". | Benchmark fairly against Standard, Bolt, Eco Saver, and Scheduled ordering; integrate via documented MCP tool contract boundary without inventing APIs. |
| **E. Student & Partner Experience** | Students want Swiggy-grade speed, food imagery, ≤₹100 clarity, and zero mid-class anxiety. Partners need simple batch ACK, stopwatch prep logging, and clear cap controls. | Complete Swiggy-inspired UI redesign (`#FC8019`, `#282C3F`, local appetizing food photography, mobile-first), interactive partner ACK & SKU telemetry console, and clear `SIMULATED` notices. |
