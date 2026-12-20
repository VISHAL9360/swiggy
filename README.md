# BreakBite 2.0

Campus-specific demand and fulfilment coordination layer for the **Swiggy "Food for Thought 2.0"** competition — built by **Team Neural Architects** (*Aishwariya J, Vishal K, Abishek K S*).

> **Prototype Notice:** Components that simulate external Swiggy Food MCP calls, SMS OTPs, or campus gate telemetry are explicitly labelled `SIMULATED` across the UI and API.

---

## Primary Research Basis (n = 55 Students)
- **90.9%** have breaks of **20 minutes or less**
- **89.1%** have a meal budget of **Rs.100 or less**
- **70.9%** fear food arriving **mid-class**
- **60.0%** rush to **crowded canteens**
- **40.0%** cite **unclear pickup points**
- **40.0%** cite **high fees on small solo orders**
- **30.9%** **skip eating** altogether

### Four Modules
1. **Break-Pulse**: Timetable sync that unlocks optional Early Reserve and last-minute Quick-Pick windows.
2. **BreakClock**: Deterministic cutoff engine that hides items which cannot beat the next class bell.
3. **Auto-Slot + Capacity Guard**: Row-locked (`SELECT ... FOR UPDATE`) atomic holds that prevent overselling.
4. **Wave Pickup + Recovery**: Verified rotating QR/OTP handover and automatic slot close/shift on delays.

### Design System (Swiggy Light Theme)
- Tokens in [tokens.css](frontend/src/styles/tokens.css) and [tailwind.config.ts](frontend/tailwind.config.ts) (`#FF5200` primary, `#FFFFFF` surfaces, `#E9E9EB` borders, `#282C3F` primary text, `#60B246`/`#D43D40`/`#FFB54A` statuses).
- Reusable component kit in `frontend/src/components/ui/` and live showcase at `http://localhost:5173/style-guide`.

---

## Architecture Diagram

```mermaid
flowchart LR
    S["Student App (React + Vite)"] -->|JWT + REST / WS| API["FastAPI Monolith + In-Process APScheduler"]
    P["Partner ACK & SKU Console"] -->|JWT + REST| API
    G["Gate Handover QR/OTP Scanner"] -->|JWT + REST| API
    A["Admin Analytics & Recovery"] -->|JWT + REST| API

    S -.->|Read-Only Anon Realtime| RT["Supabase Realtime (order_status_public, slot_capacity_public)"]

    API --> BC["BreakClock P90 Filter"]
    API --> CG["Capacity Guard (SELECT ... FOR UPDATE)"]
    API --> HO["60s Signed QR & OTP Handover"]
    API --> REC["Mode A-D Fallback & Reconciliation"]
    API --> ST["Supabase Storage (menu-images)"]
    API --> MCP["SwiggyMcpClient Adapter"]

    MCP -->|USE_MOCK_SWIGGY=true| MOCK["MockSwiggyMcpClient (SIMULATED)"]
    MCP -->|USE_MOCK_SWIGGY=false| REAL["RealSwiggyMcpClient (REAL MCP)"]

    CG --> PG[("Supabase PostgreSQL (Pooler :6543 / Direct :5432)")]
    HO --> PG
    REC --> PG
    PG -->|Triggers| RT
```

---

## Run locally (no Docker)

Everything runs directly on your machine using Python 3.11+ (`venv`), Node 18+ (`npm`), and Supabase-hosted PostgreSQL. All business logic, JWT authentication, and APScheduler jobs stay inside the FastAPI process.

1. **Create the Supabase project and copy the connection strings and keys**:
   - Create a project on `supabase.com`.
   - From **Project Settings → Database → Connection string**, copy:
     - **Transaction pooler (`:6543`)** for `DATABASE_URL` (`postgresql+asyncpg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`)
     - **Direct connection (`:5432`)** for `DIRECT_URL` (`postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`)
   - From **Project Settings → API**, copy `SUPABASE_URL`, `anon` public key, and `service_role` secret key (backend only).
2. **Copy `.env.example` to `.env` in `backend` and `frontend` and fill the values**:
   - `backend/.env.example` → `backend/.env`
   - `frontend/.env.example` → `frontend/.env`
3. **Run setup** (`setup.bat` on Windows, `./setup.sh` on Mac/Linux):
   - Creates `backend/venv`, installs `backend/requirements.txt`, and runs `npm install` in `frontend`.
4. **Run seed** (`seed.bat` on Windows, `./seed.sh` on Mac/Linux):
   - Runs `alembic upgrade head` (via `DIRECT_URL`, applying [rls.sql](backend/supabase/rls.sql)) and `python -m app.seed` idempotently.
5. **Start the backend, then start the frontend**:
   - **Backend (Terminal 1)**: run `run_backend.bat` (Windows) or `./run_backend.sh` (Mac/Linux), which activates `backend/venv` and executes `uvicorn app.main:app --reload --port 8000`.
   - **Frontend (Terminal 2)**: run `run_frontend.bat` (Windows) or `./run_frontend.sh` (Mac/Linux), which runs `npm run dev` on Vite port `5173`.
6. **Verify**:
   - App: `http://localhost:5173`
   - OpenAPI Docs: `http://localhost:8000/docs`
   - Supabase DB Health Check: `http://localhost:8000/health`

---

## Deployment (no Docker)

- **Database (Supabase)**: Run `alembic upgrade head` and `python -m app.seed` once against your Supabase `DIRECT_URL`. RLS is enabled on all 16 business tables; `anon` has read-only `SELECT` access solely on `order_status_public` and `slot_capacity_public`.
- **Backend (Render or Railway native Python service)**:
  - Root directory: `backend` (see [render.yaml](render.yaml) and [backend/Procfile](backend/Procfile))
  - Build command: `pip install -r requirements.txt`
  - Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - Set `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `HANDOVER_SIGNING_SECRET`, `USE_MOCK_SWIGGY`, and `CORS_ORIGINS` in the hosting dashboard.
- **Frontend (Vercel or Netlify)**:
  - Root directory: `frontend`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Set `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.

---

## Demo Credentials (Password: `BreakBite@123`)

| Role | Email | Phone (Simulated OTP: `123456`) | Default Landing Page |
|---|---|---|---|
| **STUDENT** (Primary) | `ananya@sece.ac.in` | `+919876543210` | `/student/home` |
| **STUDENT** (Secondary) | `rohan@sece.ac.in` | `+919876543211` | `/student/home` |
| **RESTAURANT** (Campus Spice Express) | `spice@partner.breakbite.in` | `+919876543220` | `/partner/ack` |
| **RESTAURANT** (Bowl & Roll Kitchen) | `bowl@partner.breakbite.in` | `+919876543221` | `/partner/ack` |
| **GATE_STAFF** (Main Gate Bay A) | `gate@sece.ac.in` | `+919876543230` | `/gate/verify` |
| **ADMIN** (Neural Architects Ops) | `admin@breakbite.in` | `+919876543240` | `/admin/analytics` |

---

## Testing (from `backend/venv`)

```bash
cd backend
# Windows: venv\Scripts\activate
# Mac/Linux: source venv/bin/activate
python -m pytest -v
```

Includes:
- `tests/test_breakclock.py`: Deterministic P90 BreakClock cutoff (6-min wrap feasible at 11:00, 19-min dish hidden), stopwatch quantile updates, and Rs.22.00 default unit economics verification.
- `tests/test_capacity_concurrency.py`: **50 parallel hold requests** against PostgreSQL `SELECT ... FOR UPDATE` proving **0 oversells** (exactly 8 succeed, 42 rejected with HTTP 409) and automatic expiry release.
- `tests/test_idempotency_and_recovery.py`: Idempotency replay, consent enforcement, `UNKNOWN` reconciliation, Mode A→D ladder, and 3-min ACK timeout auto-close.
- `tests/test_e2e_flow.py`: Full HTTP end-to-end flow from student login → Quick-Pick → hold → checkout → partner ACK/ready → rotating QR/OTP → single-use gate verification → collected.
- `tests/test_supabase_smoke.py`: Verifies `/health`, RLS enforcement on `anon` vs business tables, PostgreSQL `pg_try_advisory_lock`, and 50-parallel-hold capacity guard with cleanup.

---

## Short Demo Script — The 11:15 AM Wave Scenario

1. **Timetable Saved (`/student/setup`)**: Sign in as `ananya@sece.ac.in`. Verify Sri Eshwar College of Engineering (`Mode A`), `Main Gate Staging Bay A`, and the `11:15 – 11:30 Morning Break` window are saved.
2. **11:00 AM Quick-Pick Opens (`/student/home` & `/student/menu`)**: Toggle the top-bar clock pill to **11:00 Demo (SIM)**.
   - On `/student/menu`, **Crispy Veg Paneer Wrap** (6-min prep + 5-min travel + 2-min staging + 2-min margin = 15 min) shows **FEASIBLE · Latest safe 11:00**.
   - **Slow-Dum Paneer Biryani Bowl** (19-min prep = 28 min total) is **hidden**. Click **Show hidden items** to inspect the full P90 breakdown.
3. **11:02 Atomic Hold & Individual Checkout (`/student/cart`)**: Click **ADD** on Paneer Wrap and lock a 2:00 atomic hold (`SELECT ... FOR UPDATE`). Review the itemised bill (`Rs.79 + Rs.6 delivery + Rs.2 platform - Rs.4 discount = Rs.83`), check the **Explicit Consent** box, and place the individual order (`SIMULATED` label shown).
4. **Partner Batch ACK & Ready (`/partner/ack`)**: Sign in as `spice@partner.breakbite.in`, accept the `Morning Break (11:15)` batch before the 3-min SLA, and click **Mark Batch Ready**.
5. **11:15 Verified QR/OTP Handover (`/student/orders/:id` → `/gate/verify`)**: View Ananya's rotating 60-second signed QR & 6-digit OTP, then sign in as `gate@sece.ac.in` to scan QR / enter OTP. The order transitions to **COLLECTED**, records handover timestamp, and logs **+21 minutes of Break Time Recovered**.
