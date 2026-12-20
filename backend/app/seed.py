import asyncio
import logging

from app.core.config import sanitize_log_message
from app.db.session import AsyncSessionLocal, engine
from app.services.seed_service import seed_database

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("breakbite.seed")


async def run_seed() -> None:
    try:
        async with AsyncSessionLocal() as db:
            await seed_database(db)
        logger.info("Idempotent seed completed successfully (python -m app.seed).")
    except Exception as exc:
        logger.error("Seed failed: %s", sanitize_log_message(str(exc)))
        raise
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
