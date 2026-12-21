# BreakBite 2.0 — Smart Break-Time Food Access

> **Independent Concept Prototype** (Swiggy-inspired UI/UX redesign — **NOT** an official Swiggy production app).
> Built for the **Swiggy "Food for Thought 2.0"** proposal by **Team Neural Architects**.
> **Core principle:** *Only promise a break window when every required operational step can be verified.*

---

## What Changed in This Redesign

This branch (`feat/breakbite-swiggy-redesign`) reconstructs the BreakBite 2.0 prototype around the **latest revised 5-slide proposal**, deep external Swiggy/MCP research, and a complete Swiggy-inspired visual redesign:

- **Complete Swiggy-inspired UI/UX overhaul** (`#FC8019` orange, `#282C3F` deep navy, `#FFFFFF` cards, `#1BA672`/`#D43D40`/`#F59E0B` statuses, mobile-first layout, custom non-Swiggy BreakBite clock-bite emblem, persistent floating cart bar, and bundled local studio food photography in `frontend/public/images/`).
- **Zero-setup local persistence** via SQLite (`sqlite+aiosqlite:///./breakbite_local.db`) with full PostgreSQL/Supabase pooler, RLS & advisory-lock compatibility preserved.
- **Mode B default enforcement**: Launch defaults to **Mode B** (verified external delivery point) until written campus approval (`written_campus_approval=true`) unlocks Mode A pickup.
- **BreakClock v2 safety gates**: Deterministic P90 formula (zero LLM), **missing-data suppression** (never guesses empty estimates), **thin-sample withholding** (`< 5` observed prep samples), and **next-feasible-break suggestions**.
- **Interactive Demo Clock switcher** (`Live IST`, `10:50`, `10:58`, `11:00`, `11:02`, custom `HH:MM`) persisted across reloads + **live BreakClock mini-simulator** on the landing page.
- **Honest Swiggy Food MCP adapter**: `RealSwiggyMcpClient` refactored from invented REST paths to the documented **Streamable HTTP JSON-RPC 2.0** contract at `https://mcp.swiggy.com/food` (OAuth 2.1 + PKCE). `MockSwiggyMcpClient` stays active by default and is explicitly labelled `SIMULATED`.
- **Transparent analytics & economics**: Reports **median & P90** break minutes recovered, separates **GMV vs net revenue**, **net-new vs shifted** orders, and **pilot setup cost (`₹15k–₹25k`)** from per-order economics, and marks **`≥90%` ready-before-break** as a *proposed pilot threshold* (not achieved result).
- **Corrected primary survey copy**: Exact `n=55` findings (`Dec 4–7, 2026`; `38` Sri Eshwar College, `17` other colleges; `54/55` years 2–3), explicitly labelled *directional, not proof of paid demand*.

---

## Documentation Suite

| Document | Contents |
|---|---|
| [docs/presentation-audit.md](docs/presentation-audit.md) | Slide-by-slide audit (Slides 01–05) across 5 perspectives & discrepancies fixed |
| [docs/product-requirements.md](docs/product-requirements.md) | Classified requirements register (Confirmed / Proposed / Research / Assumption / External / Simulated) |
| [docs/requirements-traceability.md](docs/requirements-traceability.md) | Proposal → feature → status → evidence matrix |
| [docs/research-and-competitive-analysis.md](docs/research-and-competitive-analysis.md) | Verified Swiggy ecosystem analysis (Bolt, Eco Saver, 99 Store, Student Rewards, Scheduled Ordering) |
| [docs/mcp-integration-audit.md](docs/mcp-integration-audit.md) | Official `mcp.swiggy.com/food` JSON-RPC 2.0 tool boundary vs simulated partner/ops dependencies |
| [docs/data-source-matrix.md](docs/data-source-matrix.md) | Data-source truthfulness & fallback matrix |
| [docs/financial-assumptions.md](docs/financial-assumptions.md) | Illustrative unit economics, Eco Saver benchmark & pilot budget assumptions |
| [docs/testing-report.md](docs/testing-report.md) | Automated pytest, production build & browser QA verification report |

---

## Quick Start (Local Prototype — Zero External Credentials Needed)

### 1. Backend (FastAPI + Persistent Local SQLite)
```bash
cd backend
# Optional: copy .env.example to .env (defaults to local SQLite + SIMULATED MCP automatically)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- API Docs: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/health`

*(For Supabase PostgreSQL deployment, set `DATABASE_URL` and `DIRECT_URL` in `backend/.env` and run `alembic upgrade head` — including migration `9c4e7f2b1a01_revised_proposal_alignment.py`.)*

### 2. Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
- App: `http://localhost:5173`

---

## Demo Accounts (Password: `BreakBite@123`)

| Role | Email | Default View |
|---|---|---|
| **Student** (Primary) | `ananya@sece.ac.in` | `/student/home` |
| **Student** (Secondary) | `rohan@sece.ac.in` | `/student/home` |
| **Partner** (Campus Spice Express) | `spice@partner.breakbite.in` | `/partner/ack` |
| **Partner** (Bowl & Roll Kitchen) | `bowl@partner.breakbite.in` | `/partner/ack` |
| **Gate Staff** | `gate@sece.ac.in` | `/gate/verify` |
| **Admin Ops** | `admin@breakbite.in` | `/admin/analytics` |

*(Simulated phone OTP: `+919876543210` with OTP `123456`. No real SMS is sent.)*

---

## Core Modules & Demo Script (11:15 AM Wave)

1. **Try BreakClock on `/`**: Toggle `10:50 → 10:58 → 11:00 → 11:02` to watch *Crispy Veg Paneer Wrap* flip from `Feasible` to `Hidden`, while *Slow-Dum Biryani* (19m prep) stays hidden and *Loaded Masala Fries* (2/5 samples) stays withheld.
2. **Student Flow (`/student/home` → `/student/menu` → `/student/cart`)**: Add *Paneer Wrap* (`₹79`, est. payable `₹83`), inspect the **Details** modal for the stacked P90 pipeline bar, lock a **2:00 internal hold** (explicitly labelled not a live kitchen/rider lock), optionally toggle **Simulate MCP Timeout (`UNKNOWN`)**, confirm explicit consent, and track live!
3. **Partner Telemetry (`/partner/ack` & `/partner/slots`)**: Accept/Ready batches (`SIMULATED POS`), click **Simulate ACK Timeout** to verify slot delay + subsequent auto-close, and log 3 stopwatch prep samples on *Loaded Masala Fries Cup* (`2/5 → 5/5`) to unlock it on the student menu!
4. **Gate Handover (`/gate/verify`)**: Verify rotating 60s **SIMULATED** QR/OTP once; replaying the same token returns HTTP `409`.
5. **Admin & Economics (`/admin/analytics` & `/recovery`)**: Inspect simulated KPIs, toggle **Written Campus Approval** (Mode B ↔ Mode A), and adjust Net-New Share & Pilot Setup Cost sliders.

---

## Running Tests

```bash
cd backend
python -m pytest tests/test_breakclock.py tests/test_capacity_concurrency.py tests/test_idempotency_and_recovery.py tests/test_e2e_flow.py -v
```
*(In environments with broken global pytest plugins, prefix with `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1` and add `-p pytest_asyncio.plugin`.)*

```bash
cd frontend
npm run build
```

---

## Prototype Honesty Notice
- All external Swiggy Food MCP calls, Partner ACK confirmations, P50/P90 stopwatch logs, SMS OTPs, campus gate QR/OTP verification, and 14-day analytics records are **`SIMULATED`**.
- **No written campus approval** is claimed — launch defaults to **Mode B**.
- **No live pilot results** are claimed — `≥90%` ready-before-break is a proposed pilot threshold.
- Survey numbers (`n=55`, Dec 4–7, 2026) are **directional**, not proof of paid demand.
