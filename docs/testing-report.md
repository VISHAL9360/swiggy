# BreakBite 2.0 — Testing & Verification Report

> **Test date:** 2026-12-21
> **Branch:** `feat/breakbite-swiggy-redesign`
> **Environment:** Windows · Python 3.13.3 · Node v24.4.1 · Vite 6.4.6 · SQLite local DB (`sqlite+aiosqlite`) · Chrome Headless CDP

---

## 1. Automated Backend Tests (`pytest`)

Command:
```bash
cd backend
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 python -m pytest -p pytest_asyncio.plugin \
  tests/test_breakclock.py \
  tests/test_capacity_concurrency.py \
  tests/test_idempotency_and_recovery.py \
  tests/test_e2e_flow.py -v
```

**Result:** `13 passed, 0 failed` (12 upstream `python-jose` `utcnow()` deprecation warnings; no code errors).

| Test | What It Proves | Result |
|---|---|---|
| `test_breakclock_feasible_6min_wrap_at_1058_and_1100` | `6m prep + 5m route + 2m staging + 2m safety = 15m` → cutoff `11:00` feasible at `10:58` & `11:00` | PASSED |
| `test_breakclock_hides_19min_dish_and_19min_total_at_1100` | `19m` prep (`28m` total) and `19m` total vs `15m` remaining both marked infeasible / hidden | PASSED |
| `test_breakclock_exact_boundary_one_second_late` | `11:00:01` strictly rejected | PASSED |
| `test_breakclock_missing_data_withheld_no_guessing` | Missing prep or route telemetry → `WITHHELD_MISSING_DATA` (`N/A`, never invented) | PASSED |
| `test_breakclock_thin_sample_withheld` | `2/5` observed prep samples → `WITHHELD_THIN_SAMPLE` | PASSED |
| `test_stopwatch_prep_quantile_recomputation_and_empty` | Empty samples return `(None, None)`; valid samples compute integer `P50 ≤ P90` | PASSED |
| `test_capacity_breakdown_identifies_weakest_link` | `min(8, 5, 12, 9, 7) = 5` identifies `Route` as bottleneck | PASSED |
| `test_unit_economics_and_percentiles_revised_proposal` | Default `₹40 − ₹12 − ₹3.50 − ₹2.50 = ₹22` net-new, `₹0` shifted delta, setup cost separated, median & P90 percentiles | PASSED |
| `test_50_parallel_holds_zero_oversells` | 50 concurrent hold requests on `capacity=8` → **8 acquired, 42 rejected (`HTTP 409`), 0 oversells**; expiry restores full capacity | PASSED |
| `test_idempotency_and_unknown_reconciliation` | Missing consent rejected (`400`); timeout → `UNKNOWN`; idempotent replay returns same order; reconciliation resolves cleanly | PASSED |
| `test_operating_mode_ladder_a_to_d` | Without `written_campus_approval` → **Mode B default**; approval unlocks Mode A; restricted → B; unserviceable → C; no sim → D | PASSED |
| `test_auto_close_after_missing_ack` | Missed 3-min ACK marks slot `DELAYED` and auto-closes subsequent open slots | PASSED |
| `test_e2e_1115_student_to_gate_collected` | Full journey: login → Quick-Pick `11:00` → hold → checkout → partner ACK → ready → rotating QR/OTP → single-use verify (`409` on replay) | PASSED |

> **Note:** `tests/test_supabase_smoke.py` requires live Supabase credentials (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`) and was not run against an external database.

---

## 2. Frontend Type Check & Production Build

Command: `cd frontend && npm run build` (`tsc -b && vite build`)

- **Result:** `0 TypeScript errors`, built cleanly in `10.82s`.
- Output: `dist/index.html` (`0.90 kB`), `dist/assets/index-*.css` (`40.93 kB`), `dist/assets/index-*.js` (`1,404.51 kB`, gzip `398.44 kB`).

---

## 3. Live Runtime & Headless Browser QA (Chrome CDP)

Servers verified:
- Backend: `http://127.0.0.1:8000/health` → `{"status":"ok","db_mode":"sqlite-local","mcp_mode":"SIMULATED","default_operating_mode":"B"}`
- Frontend: `http://127.0.0.1:4173` (proxying `/api` & `/ws` to FastAPI)

| Check | Result |
|---|---|
| Console errors across all pages | `0` (`[]`) |
| Uncaught page exceptions | `0` (`[]`) |
| Broken images across all pages | `0` (`[]`) — 6 bundled local studio food photos in `frontend/public/images/` |
| Horizontal overflow (`1440×900` desktop & `390×844` mobile) | `False` on every screen |
| Interactive landing BreakClock (`10:58` → `11:02`) | `Paneer Wrap` flipped to `Hidden · Missed 11:00` (`True`) |
| Quick-Pick → Add → Floating Cart Bar → Lock 2:00 Hold | Active hold rendered immediately with `01:58` TTL & `₹73` bill (`₹69 + ₹6 + ₹2 − ₹4`) |
| BreakClock Item Details modal (portaled) | Centered cleanly over full viewport with dark blurred backdrop |
| Recharts chart rendering (`AdminAnalytics` & `About`) | Full-width verified (`554px`, `554px`, `535px`, `655px`) with `isAnimationActive={false}` |

### Visual Bugs Caught & Fixed During QA
1. **Desktop & mobile navbar collision/clipping** → Removed redundant campus chip from center bar, hid subtitle below `sm:`, kept user name `2xl:`-only so all nav links fit unclipped.
2. **Naive SQLite UTC ISO strings showing `05:45 IST` instead of `11:15 IST`** → Added `parseUtcDate()` appending `'Z'` when timezone offset is absent across `format.ts`, `Countdown.tsx`, and `CartCheckoutPage.tsx`.
3. **Modal trapped inside animated parent container** → Removed `transform` from `fadeInUp` and portaled Item Details modal to `document.body`.
4. **Flash of empty cart right after locking hold** → Primed `['active-hold']` React Query cache in `holdMutation.onSuccess`.
5. **Duplicate `(Mode B) (Mode B)` pickup label** → Deduplicated dropdown label formatter on Quick-Pick & Checkout pages.
6. **Copy polish** → Fixed literal backticks around `mcp.swiggy.com/food` on `/about`, fixed double parens on `AdminAnalyticsPage`, shortened OTP placeholder on `/gate/verify`, and standardized `₹` formatting.

---

## 4. Captured Screenshots (`docs/screenshots/`)

- `01-landing-desktop.png` & `02-landing-mobile.png`
- `03-student-home-desktop.png`
- `04-quick-pick-menu-desktop.png` & `05-quick-pick-menu-mobile.png`
- `06-breakclock-modal-desktop.png`
- `07-cart-checkout-desktop.png`
- `08-admin-analytics-charts.png` & `08b-unit-economics-desktop.png`
- `09-partner-ack-desktop.png`
- `10-partner-slots-desktop.png`
- `11-recovery-ladder-desktop.png`
- `12-about-research-desktop.png`
- `13-gate-verify-desktop.png`
