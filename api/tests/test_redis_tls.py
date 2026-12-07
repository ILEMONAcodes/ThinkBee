import pytest

from app.core.config import Settings
from app.main import create_app, lifespan
from app.worker import worker_redis_settings


async def test_guest_redis_uses_the_configured_ca_and_verifies_the_hostname(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        _env_file=None,
        guest_assistant_enabled=True,
        redis_url="rediss://localhost:6380/0?ssl_cert_reqs=none&ssl_check_hostname=false",
        redis_ca_cert="certs/redis.crt",
        guest_assistant_redis_timeout_seconds=8.5,
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    app = create_app()

    async with lifespan(app):
        options = app.state.guest_assistant_redis.connection_pool.connection_kwargs
        assert options["ssl_ca_certs"] == settings.redis_ca_cert
        assert options["ssl_cert_reqs"] == "required"
        assert options["ssl_check_hostname"] is True
        assert options["socket_connect_timeout"] == options["socket_timeout"] == 8.5


def test_worker_uses_the_configured_ca_for_tls() -> None:
    settings = Settings(
        _env_file=None,
        redis_url="rediss://localhost:6380/0",
        redis_ca_cert="certs/redis.crt",
    )
    connection = worker_redis_settings(settings)
    assert connection.ssl
    assert connection.ssl_ca_certs == settings.redis_ca_cert
    assert connection.ssl_cert_reqs == "required"
    assert connection.ssl_check_hostname
