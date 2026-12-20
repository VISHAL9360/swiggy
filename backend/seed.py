import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.core.database import AsyncSessionLocal
from app.services.seed_service import seed_database


async def main() -> None:
    async with AsyncSessionLocal() as db:
        await seed_database(db)
    print("Seed completed successfully.")


if __name__ == "__main__":
    asyncio.run(main())
