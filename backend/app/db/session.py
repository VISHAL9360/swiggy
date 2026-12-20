from collections.abc import AsyncGenerator
from typing import Any, Dict

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings


settings = get_settings()


def build_async_connect_args(require_ssl: bool) -> Dict[str, Any]:
    """
    Supabase transaction pooler (port 6543) does not support prepared statements.
    Disables both asyncpg's statement cache and SQLAlchemy's prepared statement cache.
    """
    args: Dict[str, Any] = {
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
    }
    if require_ssl:
        args["ssl"] = "require"
    return args


engine: AsyncEngine = create_async_engine(
    settings.effective_async_database_url,
    echo=False,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    pool_recycle=300,
    connect_args=build_async_connect_args(settings.should_require_db_ssl),
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


def create_worker_engine() -> AsyncEngine:
    """
    Uses DIRECT_URL (port 5432) when configured so session-level PostgreSQL advisory locks
    never pin connections on the port-6543 transaction pooler.
    """
    if settings.DIRECT_URL:
        return create_async_engine(
            settings.effective_direct_async_url,
            echo=False,
            pool_pre_ping=True,
            pool_size=3,
            max_overflow=2,
            connect_args=build_async_connect_args(settings.should_require_db_ssl),
        )
    return engine


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
