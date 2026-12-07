import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.core.upstash import UpstashQuotaClient
from app.main import create_app, lifespan
from app.worker import worker_redis_settings


async def test_guest_native_redis_verifies_certificate_and_hostname(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        _env_file=None,
        guest_assistant_enabled=True,
        redis_url="rediss://localhost:6380/0?ssl_cert_reqs=none&ssl_check_hostname=false",
        guest_assistant_redis_timeout_seconds=8.5,
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    app = create_app()

    async with lifespan(app):
        options = app.state.guest_assistant_redis.connection_pool.connection_kwargs
        assert options["ssl_cert_reqs"] == "required"
        assert options["ssl_check_hostname"] is True
        assert options["socket_connect_timeout"] == options["socket_timeout"] == 8.5


def test_worker_native_redis_verifies_certificate_and_hostname() -> None:
    settings = Settings(
        _env_file=None,
        redis_url="rediss://localhost:6380/0",
    )
    connection = worker_redis_settings(settings)
    assert connection.ssl
    assert connection.ssl_cert_reqs == "required"
    assert connection.ssl_check_hostname


async def test_configured_upstash_guest_transport_does_not_need_native_redis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        _env_file=None,
        guest_assistant_enabled=True,
        redis_url="unused-invalid-native-url",
        upstash_redis_rest_url="https://redis.upstash.io",
        upstash_redis_rest_token=SecretStr("test-token"),
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    app = create_app()

    async with lifespan(app):
        assert isinstance(app.state.guest_assistant_redis, UpstashQuotaClient)


async def test_partial_upstash_config_leaves_guest_quota_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        _env_file=None,
        guest_assistant_enabled=True,
        redis_url="unused-invalid-native-url",
        upstash_redis_rest_url="https://redis.upstash.io",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    app = create_app()

    async with lifespan(app):
        assert getattr(app.state, "guest_assistant_redis", None) is None
