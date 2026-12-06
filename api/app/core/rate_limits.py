"""Atomic Redis quotas for public assistant requests."""

import hmac
from collections.abc import Awaitable
from ipaddress import ip_address, ip_network
from typing import cast

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings
from app.core.errors import AppError

# Check both budgets before charging either one. Each window starts with its first
# accepted request. Redis runs the script atomically across all API processes.
_GUEST_QUOTA = """
local retry_after = 0
for i, key in ipairs(KEYS) do
    local count = tonumber(redis.call("GET", key) or "0")
    if count >= tonumber(ARGV[i]) then
        retry_after = math.max(retry_after, redis.call("TTL", key), 1)
    end
end
if retry_after > 0 then
    return retry_after
end
for i, key in ipairs(KEYS) do
    if redis.call("INCR", key) == 1 then
        redis.call("EXPIRE", key, tonumber(ARGV[i + #KEYS]))
    end
end
return 0
"""


def guest_unavailable() -> AppError:
    return AppError(
        status_code=503,
        code="guest_unavailable",
        message="Guest questions are temporarily unavailable. Please try again later.",
    )


async def enforce_guest_quota(
    redis: Redis | None, client_host: str | None, settings: Settings
) -> None:
    secret = settings.guest_assistant_ip_hash_secret.get_secret_value()
    if redis is None or not client_host or len(secret) < 32:
        raise guest_unavailable()
    try:
        address = ip_address(client_host)
    except ValueError as exc:
        raise guest_unavailable() from exc
    if address.version == 6:
        address = ip_network((address, 64), strict=False).network_address
    digest = hmac.digest(secret.encode(), address.packed, "sha256").hex()
    try:
        retry_after = await cast(
            Awaitable[int],
            redis.eval(
                _GUEST_QUOTA,
                2,
                f"thinkbee:{{guest-assistant}}:visitor:{digest}",
                "thinkbee:{guest-assistant}:site",
                str(settings.guest_assistant_hourly_limit),
                str(settings.guest_assistant_daily_limit),
                "3600",
                "86400",
            ),
        )
    except RedisError as exc:
        raise guest_unavailable() from exc
    if retry_after:
        raise AppError(
            status_code=429,
            code="guest_rate_limited",
            message="The guest question limit has been reached. Try again later.",
            fields={"retry_after_seconds": retry_after},
            headers={"Retry-After": str(retry_after)},
        )
