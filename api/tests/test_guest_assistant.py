import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, MockTransport, Request, Response
from pydantic import SecretStr
from redis.asyncio import Redis
from redis.exceptions import ConnectionError

from app.core.config import Settings, get_settings
from app.core.rate_limits import _GUEST_QUOTA
from app.core.upstash import UpstashQuotaClient
from app.main import create_app
from app.modules.assistant.router import get_assistant_service
from app.modules.assistant.schemas import AnswerResult, QuestionRequest
from app.modules.assistant.service import AssistantService
from app.providers.ai.gemini import AnalysisUnavailable
from app.providers.ai.mock import MockAIProvider

PATH = "/api/v1/assistant/guest/ask"
MACANEY_ORIGIN = "https://macaney.com"


class RecordingProvider(MockAIProvider):
    def __init__(self) -> None:
        self.answer = AsyncMock(side_effect=super().answer_question)

    async def answer_question(self, req: QuestionRequest) -> AnswerResult:
        result: AnswerResult = await self.answer(req)
        return result


@pytest.fixture
def guest(
    monkeypatch: pytest.MonkeyPatch,
) -> tuple[FastAPI, Settings, AsyncMock, RecordingProvider]:
    settings = Settings(
        _env_file=None,
        allowed_origins=MACANEY_ORIGIN,
        guest_assistant_enabled=True,
        guest_assistant_ip_hash_secret=SecretStr("guest-test-key-" * 3),
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    app = create_app()
    quota = AsyncMock(return_value=0)
    provider = RecordingProvider()
    app.state.guest_assistant_redis = SimpleNamespace(eval=quota)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_assistant_service] = lambda: AssistantService(provider)
    return app, settings, quota, provider


async def test_accepts_only_public_text_without_creating_or_reading_an_account(
    guest: tuple[FastAPI, Settings, AsyncMock, RecordingProvider],
) -> None:
    app, _, quota, provider = guest
    async with AsyncClient(transport=ASGITransport(app), base_url="http://test") as client:
        body = {"text": "  How should I store harvested honey?  "}
        result = await client.post(
            PATH, json=body, headers={"Origin": MACANEY_ORIGIN, "X-Forwarded-For": "203.0.113.1"}
        )
        assert result.status_code == 200
        payload = result.json()
        assert payload["confidence"] and payload["warnings"]
        assert payload["context_used"] == []
        assert payload["weather_summary"] is None
        assert result.headers["cache-control"] == "no-store"
        assert result.headers["access-control-allow-origin"] == MACANEY_ORIGIN
        question = provider.answer.await_args_list[-1].args[0]
        assert question.text.endswith(body["text"].strip())
        assert question.farm_id is None
        assert question.unit_id is None
        assert question.thread_id is None
        assert question.image_keys is None

        visitor_key = quota.await_args_list[-1].args[2]
        assert "127.0.0.1" not in visitor_key
        assert (await client.post(PATH, json=body)).status_code == 200
        assert quota.await_args_list[-1].args[2] == visitor_key
        assert quota.await_args_list[-1].args[-4:] == ("5", "100", "3600", "86400")

        for invalid in [
            {"text": "  "},
            {"text": "a" * 1001},
            {"text": "hi", "image_keys": []},
            {"text": "hi", "farm_id": str(uuid4())},
        ]:
            assert (await client.post(PATH, json=invalid)).status_code == 422
        assert provider.answer.await_count == quota.await_count == 2
        assert (await client.get("/api/v1/assistant/threads")).status_code == 401


async def test_rejects_a_guest_question_before_ai_when_over_quota_or_redis_fails(
    guest: tuple[FastAPI, Settings, AsyncMock, RecordingProvider],
) -> None:
    app, settings, quota, provider = guest
    async with AsyncClient(transport=ASGITransport(app), base_url="http://test") as client:
        body = {"text": "How should I store harvested honey?"}
        quota.return_value = 85
        response = await client.post(PATH, json=body, headers={"Origin": MACANEY_ORIGIN})
        assert response.status_code == 429
        assert response.headers["retry-after"] == "85"
        assert response.headers["access-control-expose-headers"] == "Retry-After"
        assert response.json()["error"]["fields"]["retry_after_seconds"] == 85

        quota.side_effect = ConnectionError("Redis unavailable")
        response = await client.post(PATH, json=body)
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "guest_unavailable"

        settings.guest_assistant_enabled = False
        response = await client.post(PATH, json=body)
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "guest_disabled"
        assert quota.await_count == 2
        provider.answer.assert_not_awaited()


async def test_guest_redis_deadline_fails_closed_and_logs_only_error_type(
    guest: tuple[FastAPI, Settings, AsyncMock, RecordingProvider],
    caplog: pytest.LogCaptureFixture,
) -> None:
    app, settings, quota, provider = guest
    settings.guest_assistant_redis_timeout_seconds = 0.01

    async def delayed_quota(*args: object) -> int:
        await asyncio.sleep(1)
        return 0

    quota.side_effect = delayed_quota
    private_question = "How should I store a harvest from my farm?"
    async with AsyncClient(transport=ASGITransport(app), base_url="http://test") as client:
        response = await client.post(PATH, json={"text": private_question})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "guest_unavailable"
    assert "error=TimeoutError" in caplog.text
    assert private_question not in caplog.text
    assert "127.0.0.1" not in caplog.text
    provider.answer.assert_not_awaited()


async def test_guest_provider_errors_log_safe_details_without_echoing_private_data(
    guest: tuple[FastAPI, Settings, AsyncMock, RecordingProvider],
    caplog: pytest.LogCaptureFixture,
) -> None:
    app, _, _, provider = guest
    text = "private text submitted in a guest question"
    provider_error = "private raw provider message"
    failure = AnalysisUnavailable("provider_unavailable", 403)
    failure.__cause__ = RuntimeError(provider_error)
    provider.answer.side_effect = failure
    async with AsyncClient(transport=ASGITransport(app), base_url="http://test") as client:
        response = await client.post(PATH, json={"text": text})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_unavailable"
    assert text not in response.text
    assert "saved" not in response.text
    assert "reason=provider_unavailable; provider_status=403; cause=RuntimeError" in caplog.text
    assert text not in caplog.text
    assert provider_error not in caplog.text


async def test_guest_quota_uses_one_atomic_upstash_request_and_fails_closed(
    guest: tuple[FastAPI, Settings, AsyncMock, RecordingProvider],
    caplog: pytest.LogCaptureFixture,
) -> None:
    app, _, _, provider = guest
    calls = 0

    def upstash(request: Request) -> Response:
        nonlocal calls
        calls += 1
        assert request.method == "POST" and request.url.path == "/"
        assert request.headers["Authorization"] == "Bearer test-token"
        command = json.loads(request.content)
        assert command[:3] == ["EVAL", _GUEST_QUOTA, 2]
        assert command[3].startswith("thinkbee:{guest-assistant}:visitor:")
        assert command[4:] == ["thinkbee:{guest-assistant}:site", "5", "100", "3600", "86400"]
        if calls == 1:
            return Response(200, json={"result": 0})
        if calls == 2:
            return Response(200, json={"result": 180})
        return Response(401, json={"error": "private upstream response"})

    async with (
        AsyncClient(
            transport=MockTransport(upstash),
            base_url="https://redis.upstash.io",
            headers={"Authorization": "Bearer test-token"},
        ) as quota_client,
        AsyncClient(transport=ASGITransport(app), base_url="http://test") as client,
    ):
        app.state.guest_assistant_redis = UpstashQuotaClient(quota_client)
        body = {"text": "How should I store harvested honey?"}
        assert (await client.post(PATH, json=body)).status_code == 200
        limited = await client.post(PATH, json=body)
        assert limited.status_code == 429
        assert limited.headers["retry-after"] == "180"
        failed = await client.post(PATH, json=body)
        assert failed.status_code == 503
        assert failed.json()["error"]["code"] == "guest_unavailable"

    assert calls == 3
    assert provider.answer.await_count == 1
    assert "test-token" not in caplog.text
    assert "private upstream response" not in caplog.text


async def test_redis_quota_is_atomic_across_visitors() -> None:
    url = os.getenv("TEST_REDIS_URL")
    if not url:
        pytest.skip("Set TEST_REDIS_URL to run the Redis quota integration test.")
    namespace = uuid4().hex
    first, second, site = (f"thinkbee:test:{{{namespace}}}:{name}" for name in ("a", "b", "site"))
    async with Redis.from_url(url) as redis:
        try:
            responses = await asyncio.gather(
                *(redis.eval(_GUEST_QUOTA, 2, first, site, 5, 7, 60, 120) for _ in range(20))
            )
            assert responses.count(0) == 5
            assert all(0 <= seconds <= 60 for seconds in responses)
            assert await redis.get(site) == b"5"
            responses = await asyncio.gather(
                *(redis.eval(_GUEST_QUOTA, 2, second, site, 5, 7, 60, 120) for _ in range(10))
            )
            assert responses.count(0) == 2
            assert all(0 <= seconds <= 120 for seconds in responses)
            assert await redis.get(site) == b"7"
            assert await redis.get(second) == b"2"
            assert 0 < await redis.ttl(first) <= 60
            assert 0 < await redis.ttl(site) <= 120
        finally:
            await redis.delete(first, second, site)
