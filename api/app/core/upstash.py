"""Upstash REST transport for the atomic guest quota script."""

from httpx import AsyncClient, HTTPError
from redis.exceptions import RedisError


class UpstashQuotaClient:
    def __init__(self, client: AsyncClient) -> None:
        self._client = client

    async def eval(self, script: str, numkeys: int, *keys_and_args: str) -> int:
        # Send a single write without retries: a failed HTTP response may follow
        # a successful quota increment on the server.
        try:
            response = await self._client.post("/", json=["EVAL", script, numkeys, *keys_and_args])
            response.raise_for_status()
            body = response.json()
        except (HTTPError, ValueError) as exc:
            raise RedisError("Upstash quota request failed") from exc
        result = body.get("result") if isinstance(body, dict) and "error" not in body else None
        if type(result) is not int or result < 0:
            raise RedisError("Upstash quota response is invalid")
        return result
