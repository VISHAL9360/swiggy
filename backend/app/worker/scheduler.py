import asyncio
import logging
from typing import Awaitable, Callable

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import get_settings, sanitize_log_message
from app.db.session import AsyncSessionLocal, create_worker_engine, engine as primary_engine
from app.services.capacity import expire_all_stale_holds
from app.services.recovery import reconcile_unknown_orders, run_auto_close_check

logger = logging.getLogger("breakbite.worker")
settings = get_settings()

scheduler = AsyncIOScheduler(timezone="UTC")

LOCK_HOLD_EXPIRY = 910001
LOCK_AUTO_CLOSE = 910002
LOCK_RECONCILE = 910003

_sqlite_locks: dict[int, asyncio.Lock] = {
    LOCK_HOLD_EXPIRY: asyncio.Lock(),
    LOCK_AUTO_CLOSE: asyncio.Lock(),
    LOCK_RECONCILE: asyncio.Lock(),
}

_worker_engine: AsyncEngine | None = None


def _get_worker_engine() -> AsyncEngine:
    global _worker_engine
    if _worker_engine is None:
        _worker_engine = create_worker_engine()
    return _worker_engine


async def run_with_advisory_lock(lock_id: int, fn: Callable[[], Awaitable[int]]) -> int:
    """
    Guards background jobs against duplicate execution:
    - PostgreSQL: pg_try_advisory_lock / pg_advisory_unlock across multiple FastAPI workers.
    - Local SQLite prototype: in-process asyncio.Lock (single-node safe).
    """
    if settings.using_sqlite:
        lock = _sqlite_locks.setdefault(lock_id, asyncio.Lock())
        if lock.locked():
            return 0
        async with lock:
            return await fn()

    lock_engine = _get_worker_engine()
    acquired = False
    async with lock_engine.connect() as lock_conn:
        res = await lock_conn.execute(
            text("SELECT pg_try_advisory_lock(:lock_id)"),
            {"lock_id": lock_id},
        )
        acquired = bool(res.scalar())
        if not acquired:
            return 0
        try:
            return await fn()
        finally:
            try:
                await lock_conn.execute(
                    text("SELECT pg_advisory_unlock(:lock_id)"),
                    {"lock_id": lock_id},
                )
            except Exception as unlock_exc:
                logger.warning(
                    "Advisory unlock warning for %s: %s",
                    lock_id,
                    sanitize_log_message(str(unlock_exc)),
                )


async def _job_expire_holds() -> None:
    try:
        async def _work() -> int:
            async with AsyncSessionLocal() as db:
                return await expire_all_stale_holds(db)

        expired = await run_with_advisory_lock(LOCK_HOLD_EXPIRY, _work)
        if expired:
            logger.info("Expired %d stale slot holds.", expired)
    except Exception as exc:
        logger.warning("Hold expiry job error: %s", sanitize_log_message(str(exc)))


async def _job_auto_close_slots() -> None:
    try:
        async def _work() -> int:
            async with AsyncSessionLocal() as db:
                affected = await run_auto_close_check(db)
                return len(affected)

        closed_count = await run_with_advisory_lock(LOCK_AUTO_CLOSE, _work)
        if closed_count:
            logger.warning("Auto-closed/delayed %d slots due to missed partner ACK.", closed_count)
    except Exception as exc:
        logger.warning("Auto-close job error: %s", sanitize_log_message(str(exc)))


async def _job_reconcile_unknown() -> None:
    try:
        async def _work() -> int:
            async with AsyncSessionLocal() as db:
                return await reconcile_unknown_orders(db)

        reconciled = await run_with_advisory_lock(LOCK_RECONCILE, _work)
        if reconciled:
            logger.info("Reconciled %d UNKNOWN orders.", reconciled)
    except Exception as exc:
        logger.warning("Reconciliation job error: %s", sanitize_log_message(str(exc)))


def start_scheduler() -> None:
    if scheduler.running:
        return
    scheduler.add_job(_job_expire_holds, "interval", seconds=15, id="hold_expiry", replace_existing=True)
    scheduler.add_job(_job_auto_close_slots, "interval", seconds=20, id="slot_auto_close", replace_existing=True)
    scheduler.add_job(_job_reconcile_unknown, "interval", seconds=30, id="order_reconciliation", replace_existing=True)
    scheduler.start()
    backend_label = "SQLite in-process locks" if settings.using_sqlite else "PostgreSQL advisory locks"
    logger.info("APScheduler background worker started (%s).", backend_label)


async def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("APScheduler background worker stopped.")
    if _worker_engine is not None and _worker_engine is not primary_engine:
        await _worker_engine.dispose()
