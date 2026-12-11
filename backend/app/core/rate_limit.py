"""Thread-safe sliding-window rate limiter for sensitive and heavy endpoints."""

from collections import defaultdict, deque
import threading
import time
from typing import Callable

from fastapi import HTTPException, Request, Response, status

from app.config import get_settings


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check(self, bucket_key: str, max_requests: int, window_seconds: int) -> tuple[bool, int, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[bucket_key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0])) + 1)
                return False, 0, retry_after
            q.append(now)
            remaining = max(0, max_requests - len(q))
            return True, remaining, 0


_limiter = SlidingWindowRateLimiter()


def reset_rate_limits() -> None:
    """Clears all in-memory rate limit buckets (used in test setup/cleanup)."""
    _limiter.reset()


def rate_limit(scope: str, max_requests: int, window_seconds: int = 60) -> Callable:
    """FastAPI dependency enforcing per-client IP/forwarded rate limits."""

    def dependency(request: Request, response: Response) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        client_host = forwarded or (request.client.host if request.client else "unknown")
        bucket_key = f"{scope}:{client_host}"
        allowed, remaining, retry_after = _limiter.check(bucket_key, max_requests, window_seconds)
        response.headers["X-RateLimit-Limit"] = str(max_requests)
        response.headers["X-RateLimit-Remaining"] = str(remaining)

        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many requests for {scope.replace('_', ' ')}. Please wait {retry_after}s and try again.",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
