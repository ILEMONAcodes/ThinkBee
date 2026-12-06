from typing import Any

from arq import cron
from arq.connections import RedisSettings

from app.core.config import Settings, get_settings
from app.db.session import async_session_factory
from app.modules.users.deletion_service import process_pending_deletions


async def account_deletion_job(ctx: dict[str, Any]) -> int:
    """ARQ supplies a dictionary context; no personal data enters job arguments or results."""
    return await process_pending_deletions(async_session_factory, get_settings())


def worker_redis_settings(settings: Settings) -> RedisSettings:
    connection = RedisSettings.from_dsn(settings.redis_url)
    if connection.ssl and settings.redis_ca_cert:
        connection.ssl_ca_certs = settings.redis_ca_cert
        connection.ssl_cert_reqs = "required"
        connection.ssl_check_hostname = True
    return connection


class WorkerSettings:
    redis_settings = worker_redis_settings(get_settings())
    cron_jobs = [cron(account_deletion_job, minute=set(range(60)), run_at_startup=True)]
    # Durable pending work remains in Postgres across worker/Redis restarts.
    job_timeout = get_settings().deletion_job_timeout_seconds
