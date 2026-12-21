from contextlib import asynccontextmanager
import logging
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api import admin, auth, breaks, campuses, gate, holds, menu, orders, partner, recovery, ws
from app.core.config import get_settings, sanitize_log_message
from app.core.rate_limit import RateLimitMiddleware
from app.db.session import AsyncSessionLocal, Base, engine
import app.models.entities  # noqa: F401
from app.services.seed_service import seed_database
from app.worker.scheduler import start_scheduler, stop_scheduler

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("breakbite")
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        if settings.using_sqlite:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
        async with AsyncSessionLocal() as db:
            await seed_database(db)
        logger.info("BreakBite database seeded/verified on startup (%s).", "SQLite local" if settings.using_sqlite else "PostgreSQL")
    except Exception as exc:
        logger.warning("Startup seed check skipped/failed: %s", sanitize_log_message(str(exc)))

    start_scheduler()
    try:
        yield
    finally:
        await stop_scheduler()


app = FastAPI(
    title="BreakBite 2.0 API",
    version="2.0.0",
    description="Campus-specific demand and fulfilment coordination layer for Swiggy Food for Thought 2.0 (Team Neural Architects).",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(RateLimitMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=500)
# CORSMiddleware MUST be added last so it is outermost and attaches ACAO headers even on 429/500 responses
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list(),
    allow_origin_regex=r"^https://breakbite[a-z0-9-]*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(campuses.router)
app.include_router(breaks.router)
app.include_router(menu.router)
app.include_router(holds.router)
app.include_router(orders.router)
app.include_router(partner.router)
app.include_router(gate.router)
app.include_router(admin.router)
app.include_router(recovery.router)
app.include_router(ws.router)


@app.get("/health", tags=["system"])
async def health():
    mcp = get_swiggy_mcp_client()
    t0 = time.perf_counter()
    db_connected = False
    error_detail = None
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        db_connected = True
    except Exception as exc:
        error_detail = sanitize_log_message(str(exc))

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return {
        "status": "ok" if db_connected else "degraded",
        "service": "breakbite-api",
        "api_version": "auth-oauth-otp-v3",
        "db_connected": db_connected,
        "db_mode": "sqlite-local" if settings.using_sqlite else "postgresql",
        "db_latency_ms": latency_ms,
        "mcp_mode": mcp.adapter_label,
        "default_operating_mode": "B",
        "pooler_prepared_statements_disabled": not settings.using_sqlite,
        "supabase_configured": settings.is_supabase_configured,
        "error": error_detail,
    }


@app.get("/api/v1/system/status", tags=["system"])
async def system_status():
    mcp = get_swiggy_mcp_client()
    return {
        "app": settings.APP_NAME,
        "mcp_mode": mcp.adapter_label,
        "mcp_endpoint": settings.SWIGGY_MCP_ENDPOINT,
        "is_real_mcp": settings.is_real_mcp,
        "db_mode": "sqlite-local" if settings.using_sqlite else "postgresql",
        "default_operating_mode": "B",
        "min_prep_samples": settings.MIN_PREP_SAMPLES,
        "supabase_configured": settings.is_supabase_configured,
        "storage_configured": settings.has_supabase_storage,
        "hold_ttl_seconds": settings.HOLD_TTL_SECONDS,
        "ack_timeout_seconds": settings.ACK_TIMEOUT_SECONDS,
        "handover_token_ttl_seconds": settings.HANDOVER_TOKEN_TTL_SECONDS,
        "default_slot_capacity": settings.DEFAULT_SLOT_CAPACITY,
        "timezone": settings.APP_TIMEZONE,
    }
