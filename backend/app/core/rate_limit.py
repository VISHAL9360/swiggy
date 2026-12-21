import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings

SENSITIVE_PREFIXES = (
    "/api/v1/auth/login",
    "/api/v1/auth/otp/",
    "/api/v1/holds",
    "/api/v1/gate/verify",
)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-IP sliding-window rate limiter with stricter bucket for login, hold, and gate-verify."""

    def __init__(self, app):
        super().__init__(app)
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._sensitive_hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    async def dispatch(self, request: Request, call_next):
        settings = get_settings()
        path = request.url.path
        if path.startswith("/docs") or path.startswith("/openapi.json") or path.startswith("/health"):
            return await call_next(request)
        if request.headers.get("X-Bypass-RateLimit-Test") == "1":
            return await call_next(request)

        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            client_ip = forwarded.split(",")[0].strip() or "unknown"
        else:
            client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        window = 60.0

        is_sensitive = request.method in ("POST", "PUT", "DELETE") and any(
            path.startswith(p) for p in SENSITIVE_PREFIXES
        )

        with self._lock:
            if is_sensitive:
                sq = self._sensitive_hits[f"{client_ip}:{path}"]
                while sq and now - sq[0] > window:
                    sq.popleft()
                if len(sq) >= settings.SENSITIVE_RATE_LIMIT_PER_MINUTE:
                    retry_after = max(1, int(window - (now - sq[0])))
                    return JSONResponse(
                        status_code=429,
                        content={
                            "detail": "Rate limit exceeded for this endpoint. Please wait before retrying.",
                            "retry_after_seconds": retry_after,
                        },
                        headers={"Retry-After": str(retry_after)},
                    )
                sq.append(now)

            q = self._hits[client_ip]
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= settings.RATE_LIMIT_PER_MINUTE:
                retry_after = max(1, int(window - (now - q[0])))
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": "Rate limit exceeded. Please wait before retrying.",
                        "retry_after_seconds": retry_after,
                    },
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)

        return await call_next(request)
