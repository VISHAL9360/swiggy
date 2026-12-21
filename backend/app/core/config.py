import re
from functools import lru_cache
from pathlib import Path
from typing import List, Optional
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"
BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


def is_sqlite_url(url: str) -> bool:
    return url.strip().lower().startswith("sqlite")


def _strip_asyncpg_query_params(url: str) -> str:
    """Removes psycopg2-only query params like sslmode/pgbouncer before passing to asyncpg."""
    parsed = urlparse(url)
    if not parsed.query:
        return url
    filtered = [(k, v) for k, v in parse_qsl(parsed.query) if k.lower() not in ("sslmode", "pgbouncer")]
    return urlunparse(parsed._replace(query=urlencode(filtered)))


def to_async_db_url(raw_url: str) -> str:
    url = raw_url.strip()
    if is_sqlite_url(url):
        if url.startswith("sqlite:///"):
            return "sqlite+aiosqlite:///" + url[len("sqlite:///") :]
        return url
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    elif url.startswith("postgresql+psycopg2://"):
        url = "postgresql+asyncpg://" + url[len("postgresql+psycopg2://") :]
    return _strip_asyncpg_query_params(url)


def to_sync_db_url(raw_url: str) -> str:
    url = raw_url.strip()
    if is_sqlite_url(url):
        if url.startswith("sqlite+aiosqlite:///"):
            return "sqlite:///" + url[len("sqlite+aiosqlite:///") :]
        return url
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://") :]
    elif url.startswith("postgresql+asyncpg://"):
        url = "postgresql+psycopg2://" + url[len("postgresql+asyncpg://") :]
    return url


def sanitize_log_message(message: str) -> str:
    """Scrubs passwords and bearer tokens from any exception text before logging."""
    scrubbed = re.sub(r"://([^:/\s]+):([^@\s]+)@", r"://\1:***@", str(message))
    scrubbed = re.sub(r"Bearer\s+[A-Za-z0-9\-_\.]+", "Bearer ***", scrubbed)
    return scrubbed


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[p for p in (ROOT_ENV, BACKEND_ENV) if p.exists()] or ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "BreakBite 2.0"
    ENVIRONMENT: str = "development"
    APP_TIMEZONE: str = "Asia/Kolkata"

    # Defaults to persistent local SQLite for zero-setup prototype runs.
    # Set DATABASE_URL to your Supabase postgresql+asyncpg:// pooler URL for production.
    DATABASE_URL: str = "sqlite+aiosqlite:///./breakbite_local.db"
    DIRECT_URL: str = ""
    SYNC_DATABASE_URL: str = ""
    DB_SSL_MODE: str = "auto"  # "auto" | "require" | "disable"

    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "menu-images"

    JWT_SECRET: str = "dev-breakbite-change-me-in-production-env"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 720
    HANDOVER_SIGNING_SECRET: str = "dev-breakbite-handover-hmac-change-in-prod"

    # Swiggy Food MCP Adapter (defaults to explicitly labelled SIMULATED mock)
    USE_MOCK_SWIGGY: Optional[bool] = None
    SWIGGY_MCP_MODE: str = "mock"  # "mock" | "real"
    SWIGGY_MCP_ENDPOINT: str = "https://mcp.swiggy.com/food"
    SWIGGY_MCP_API_KEY: str = ""
    SWIGGY_MCP_FAILURE_RATE: float = 0.0
    SWIGGY_MCP_LATENCY_MS: int = 0

    # Role self-registration toggle (set false in locked-down production)
    ALLOW_PRIVILEGED_SIGNUP: bool = True

    # Real SMS OTP Provider ("twilio" | "msg91" | "unconfigured")
    OTP_PROVIDER: str = "unconfigured"
    OTP_TTL_SECONDS: int = 300
    OTP_RESEND_COOLDOWN_SECONDS: int = 30
    OTP_MAX_ATTEMPTS: int = 5
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_VERIFY_SERVICE_SID: str = ""
    MSG91_AUTH_KEY: str = ""
    MSG91_TEMPLATE_ID: str = ""

    # BreakClock & Operational Thresholds
    MIN_PREP_SAMPLES: int = 5
    HOLD_TTL_SECONDS: int = 120
    ACK_TIMEOUT_SECONDS: int = 180
    HANDOVER_TOKEN_TTL_SECONDS: int = 60
    DEFAULT_SLOT_CAPACITY: int = 8
    RATE_LIMIT_PER_MINUTE: int = 240
    SENSITIVE_RATE_LIMIT_PER_MINUTE: int = 40
    CORS_ORIGINS: str = (
        "https://breakbite-coral.vercel.app,"
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:3000,http://127.0.0.1:3000"
    )

    def cors_origins_list(self) -> List[str]:
        origins = [
            origin.strip().rstrip("/")
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]
        if "https://breakbite-coral.vercel.app" not in origins:
            origins.append("https://breakbite-coral.vercel.app")
        return origins

    @property
    def using_sqlite(self) -> bool:
        return is_sqlite_url(self.DATABASE_URL)

    @property
    def effective_async_database_url(self) -> str:
        return to_async_db_url(self.DATABASE_URL)

    @property
    def effective_direct_sync_url(self) -> str:
        raw = self.DIRECT_URL or self.SYNC_DATABASE_URL or self.DATABASE_URL
        url = to_sync_db_url(raw)
        if not is_sqlite_url(url) and "supabase" in url.lower() and "sslmode=" not in url.lower():
            sep = "&" if "?" in url else "?"
            url = f"{url}{sep}sslmode=require"
        return url

    @property
    def effective_direct_async_url(self) -> str:
        raw = self.DIRECT_URL or self.DATABASE_URL
        return to_async_db_url(raw)

    @property
    def should_require_db_ssl(self) -> bool:
        if self.using_sqlite:
            return False
        mode = self.DB_SSL_MODE.lower()
        if mode == "require":
            return True
        if mode == "disable":
            return False
        raw = self.DATABASE_URL.lower()
        return "supabase" in raw or "sslmode=require" in raw

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.SUPABASE_URL
            and "<project-ref>" not in self.SUPABASE_URL
            and self.SUPABASE_URL.startswith("http")
        )

    @property
    def has_supabase_storage(self) -> bool:
        return bool(
            self.is_supabase_configured
            and self.SUPABASE_SERVICE_ROLE_KEY
            and "<service-key>" not in self.SUPABASE_SERVICE_ROLE_KEY
        )

    @property
    def is_real_mcp(self) -> bool:
        if self.USE_MOCK_SWIGGY is not None:
            return not self.USE_MOCK_SWIGGY
        return self.SWIGGY_MCP_MODE.lower() == "real"


@lru_cache
def get_settings() -> Settings:
    return Settings()
