from collections.abc import AsyncGenerator
from typing import Any, Dict

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


settings = get_settings()


def build_async_connect_args(require_ssl: bool, using_sqlite: bool = False) -> Dict[str, Any]:
    """
    Supabase transaction pooler (port 6543) does not support prepared statements.
    For local SQLite prototypes, enables busy timeout and thread sharing.
    """
    if using_sqlite:
        return {"check_same_thread": False, "timeout": 30}
    args: Dict[str, Any] = {
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
    }
    if require_ssl:
        args["ssl"] = "require"
    return args


def _create_primary_engine() -> AsyncEngine:
    if settings.using_sqlite:
        eng = create_async_engine(
            settings.effective_async_database_url,
            echo=False,
            poolclass=NullPool,
            connect_args=build_async_connect_args(False, using_sqlite=True),
        )

        @event.listens_for(eng.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=15000")
            cursor.close()

        return eng

    return create_async_engine(
        settings.effective_async_database_url,
        echo=False,
        pool_pre_ping=False,
        pool_size=10,
        max_overflow=20,
        pool_recycle=120,
        pool_timeout=15,
        connect_args=build_async_connect_args(settings.should_require_db_ssl, using_sqlite=False),
    )


engine: AsyncEngine = _create_primary_engine()

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


def create_worker_engine() -> AsyncEngine:
    """
    Uses DIRECT_URL (port 5432) when configured on PostgreSQL so session-level advisory locks
    never pin connections on the port-6543 transaction pooler.
    """
    if not settings.using_sqlite and settings.DIRECT_URL:
        return create_async_engine(
            settings.effective_direct_async_url,
            echo=False,
            pool_pre_ping=True,
            pool_size=3,
            max_overflow=2,
            connect_args=build_async_connect_args(settings.should_require_db_ssl, using_sqlite=False),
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
