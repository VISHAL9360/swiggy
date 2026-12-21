# BreakBite 2.0 — External Research & Competitive Analysis

> **Research date:** 2026-12-21
> **Policy:** Do not misrepresent existing Swiggy products or claim BreakBite's pilot targets are achieved results. Every major factual claim cites its verified source URL, access date, and verification status.

---

## 1. Existing Swiggy Ecosystem Capabilities

| Capability | Current Verified Behaviour | Source & Access Date | Verification Status |
|---|---|---|---|
| **Standard Food Ordering & Discovery** | Restaurant discovery, curated menus, item availability, cart/coupon totals, checkout, and real-time order tracking across India. | Swiggy MCP / Food Commerce Docs — https://mcp.swiggy.com/builders/docs/index.md (accessed 2026-12-21) | Verified via official docs search |
| **Swiggy Delivery ETA (Engineering)** | Multi-Input Multi-Output (MIMO) ML predicting distinct legs: Order-to-Assignment (O2A), First Mile (FM), Wait Time (WT), Last Mile (LM), and Kitchen Prep Time (KPT), evolved to deep probabilistic distribution modeling rather than naive static ETAs. Parallel formula: `max(Assignment + FM, KPT) + LM`. | Swiggy Bytes / engineering summaries — https://medium.com/swiggy-bytes (accessed 2026-12-21) | Verified via secondary engineering summaries citing Swiggy Bytes |
| **Swiggy Bolt (10-min Food)** | Ultra-fast ~10-minute delivery from curated quick-prep menus within a ~2 km radius. Swiggy explicitly does *not* notify riders if an order is Bolt and avoids speed-based penalties/incentives for rider safety. | Swiggy official blog/announcements — https://blog.swiggy.com (accessed 2026-12-21) | Verified via web search citing Swiggy official posts & NDTV Profit |
| **Swiggy Eco Saver** | Checkout delivery option allowing order batching/grouping with nearby orders heading in the same direction for a slightly longer ETA in exchange for delivery fee discounts/cashback and lower carbon emissions. | Public product/case analyses & user reports — https://nextleap.app (accessed 2026-12-21) | Verified as live feature; *no standalone official Eco Saver unit-economics PDF published* |
| **Swiggy 99 Store** | Dedicated budget meals section launched July 2025 across 175+ cities; by August 2026 expanded to 500+ cities, 1.8 lakh+ restaurant partners, items at ₹49/₹79/₹99 with qualifying free delivery parameters (~1 in 7 food orders); December 2026 added a '99 Store Widget' with Search by Train across 201 stations. | Swiggy newsroom / Economic Times — https://newsroom.swiggy.com (accessed 2026-12-21) | Verified via newsroom & ET reporting |
| **Swiggy Student Rewards** | Verified college students (college email OTP or ID card) receive perks such as discounted Swiggy One Lite (e.g., ₹1 for 3 months) and food/Instamart/Dineout offers. Standard campus delivery rules still apply (often gate collection). | Swiggy Student Rewards — https://www.swiggy.com (accessed 2026-12-21) | Verified via search citing Swiggy program page |
| **Swiggy for Work & Scheduled Ordering** | Scheduled / pre-ordered meal flows use delayed task queues/dispatch triggers. Swiggy for Work targets corporate/bulk catering with bill-to-company invoicing (`swiggyforwork.in`), not short 10–20 min student breaks. | Swiggy for Work — https://www.swiggyforwork.in (accessed 2026-12-21) | Verified via official portal |
| **Swiggy Food MCP** | Hosted Streamable HTTP JSON-RPC 2.0 server at `https://mcp.swiggy.com/food` (~20 tools) authenticated via OAuth 2.1 + PKCE via Swiggy Builders Club. | Swiggy Builders Club & GitHub — https://github.com/Swiggy/swiggy-mcp-server-manifest (accessed 2026-12-21) | Verified via official repo & docs |

> **Important nuance:** Swiggy *already* solves low-price food (**99 Store**), student discounts (**Student Rewards**), hyperlocal quick-prep speed (**Bolt**), and batched cost efficiency (**Eco Saver**). BreakBite **must not** falsely claim those capabilities do not exist.

---

## 2. Honest Competitive Differentiation Matrix

What is *genuinely differentiated* about BreakBite 2.0 versus what already exists?

| Dimension | Standard Swiggy | Swiggy Bolt | Swiggy Eco Saver | Scheduled Ordering | **BreakBite 2.0 (Hypothesis Under Test)** |
|---|---|---|---|---|---|
| **Student-controlled hard break window (start & end bell)** | No (shows ETA relative to now) | No (targets ~10m speed) | No (wider flexible window) | Partial (future slot, not bell-gated) | **Yes — Break-Pulse** anchors feasibility directly to class bell end time |
| **Item-level Latest Safe Order Time cutoff** | No (restaurant-level ETA) | Curated fast menu (~2 km) | No | Slot-level cutoff, not live P90 per item | **Yes — BreakClock** computes deterministic cutoff per SKU |
| **P90-based conservative timing vs mean ETA** | Probabilistic SLA internally; single ETA shown to user | Fixed ~10m promise on curated items | Longer flexible window | Buffer-based dispatch | **Yes** — transparent P90 prep + P90 route + staging + safety margin visible before checkout |
| **Thin-sample / missing-telemetry suppression** | ML embeddings generalize unseen items | Menu-curated eligibility | Standard fallback | Standard | **Yes** — explicit rule: thin-sample or missing inputs *withhold* the timed promise rather than guess |
| **Verified 5-factor capacity cap (`min(...) − holds`)** | Dynamic surge/restaurant pause | Restaurant queue prioritization | Batch matching post-order | Slot capacity limits | **Yes — Auto-Slot** surfaces exact weakest-link cap & holds atomically pre-checkout |
| **Low-price solo meals (`≤₹100`)** | Yes via **99 Store** (₹49/₹79/₹99) | Partial | Yes when combined w/ 99 Store | Standard menu | **Not unique on price** — borrows discipline (`≤₹100` + full payable price upfront) |
| **Batched rider cost efficiency** | Solo unless auto-batched | Hyperlocal single-trip | **Yes (core mechanism)** | Depends on dispatch | **Hypothesis to test** — synchronized wave batching to a single campus point; *must prove Δ contribution vs Eco Saver* |
| **Campus-gate permission ladder & fallback** | Standard address/gate notes | Standard address | Standard address | Standard | **Yes — Mode A→D**: defaults to Mode B until written campus approval unlocks Mode A |

---

## 3. Why Benchmark Against Eco Saver AND Normal Delivery

Because **Eco Saver** already lowers last-mile cost through order batching and **99 Store** already targets ₹49–₹99 price-sensitive Gen Z buyers, BreakBite only earns platform investment if a controlled matched-window pilot proves:
1. **Net-new completed orders** (not orders merely shifted from standard Swiggy or Eco Saver),
2. **Reliable ready-before-break rate** (proposed pilot floor: `≥90%`, unmeasured today),
3. **Measurable break minutes recovered** (median & P90, not blended average), and
4. **Positive fully-loaded contribution delta (`Δ contribution`)** vs Eco Saver and normal delivery after rider payouts, refunds/support, incentives, and site ops.

---

## 4. Primary Research Context (Directional Only)

Source: BreakBite 2.0 Team Survey — **Dec 4–7, 2026** (`n=55` self-reported responses; 38 Sri Eshwar College, 17 other colleges; 54/55 years 2–3).
- `50/55` (90.9%): breaks ≤ 20 min
- `39/55` (70.9%): delivery delay / class-timing risk
- `49/55` (89.1%): prefer ≤ ₹100/meal
- `33/55` (60.0%): usually eat at college canteen
- `17/55` (30.9%): skip food until after class
- `38/55` (69.1%): hypothetical use intent 4–5/5
- `22/55` (40.0%): pickup location is top deterrent
- `20/55`: highest-ranked feature vote for break-timed access

**Caveat:** Small, directional, convenience sample — establishes *what to test*, not commercial viability or willingness to pay.

---

## 5. Sources Referenced (Accessed 2026-12-21)
1. Swiggy Builders Club MCP Overview — https://mcp.swiggy.com/builders/docs/index.md (Official docs; verified)
2. Swiggy Builders Club `llms.txt` — https://mcp.swiggy.com/builders/llms.txt (Official docs; verified)
3. Swiggy MCP Server Manifest Repo — https://github.com/Swiggy/swiggy-mcp-server-manifest (Official GitHub; verified)
4. Swiggy Food MCP Production Access Guide — https://mcp.swiggy.com/builders/docs/operate/access.md (Official docs; verified)
5. Swiggy for Work Official Portal — https://www.swiggyforwork.in (Official portal; verified)
6. Swiggy 99 Store coverage (launch Jul 2025, 1-yr milestone Aug 2026, Train widget Dec 2026) — Swiggy Newsroom & Economic Times summaries (verified via search)
7. Swiggy Bolt overview (~10m, 2 km radius, no rider speed penalties) — Swiggy official blog & NDTV Profit summaries (verified via search)
8. Swiggy Eco Saver mechanics (order batching for fee discount/carbon reduction) — NextLeap & public product analyses (verified as feature; internal unit-economics NOT publicly verified)
9. Swiggy Bytes ETA Engineering (MIMO legs + probabilistic SLA modeling) — engineering blog summaries (verified architecture concepts)
