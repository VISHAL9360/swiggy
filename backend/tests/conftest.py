import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import AsyncSessionLocal, engine
from app.services.seed_service import seed_database


@pytest.fixture(scope="session", autouse=True)
def ensure_seeded_db():
    async def _seed_and_dispose():
        async with AsyncSessionLocal() as db:
            await seed_database(db)
        await engine.dispose()

    asyncio.run(_seed_and_dispose())
    yield
