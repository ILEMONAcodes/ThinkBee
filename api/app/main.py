import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from httpx import URL, AsyncClient, InvalidURL
from pydantic import BaseModel
from redis.asyncio import ConnectionPool, Redis

from app.core.config import get_settings
from app.core.errors import AppError, ErrorResponse, app_error_handler, validation_error_handler
from app.core.upstash import UpstashQuotaClient
from app.db.health import check_account_store
from app.modules.assistant.router import router as assistant_router
from app.modules.auth.router import router as auth_router
from app.modules.briefings.router import router as briefings_router
from app.modules.chat.router import router as chat_router
from app.modules.farms.router import router as farms_router
from app.modules.records.router import router as records_router
from app.modules.scans.router import router as scans_router
from app.modules.users.router import router as users_router

logger = logging.getLogger(__name__)


class HealthResponse(BaseModel):
    status: str


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if not settings.guest_assistant_enabled:
        yield
        return
    redis_timeout = settings.guest_assistant_redis_timeout_seconds
    upstash_url = settings.upstash_redis_rest_url
    upstash_token = settings.upstash_redis_rest_token.get_secret_value()
    if upstash_url or upstash_token:
        try:
            endpoint = URL(upstash_url)
        except InvalidURL:
            endpoint = URL("")
        if endpoint.scheme != "https" or not endpoint.host or not upstash_token:
            logger.warning("Guest quota unavailable: Upstash REST requires an HTTPS URL and token")
            yield
            return
        async with AsyncClient(
            base_url=endpoint,
            headers={"Authorization": f"Bearer {upstash_token}"},
            timeout=redis_timeout,
        ) as client:
            application.state.guest_assistant_redis = UpstashQuotaClient(client)
            yield
        return
    pool = ConnectionPool.from_url(
        settings.redis_url, socket_connect_timeout=redis_timeout, socket_timeout=redis_timeout
    )
    if settings.redis_url.startswith("rediss://"):
        pool.connection_kwargs.update(ssl_cert_reqs="required", ssl_check_hostname=True)
    async with Redis.from_pool(pool) as client:
        application.state.guest_assistant_redis = client
        yield


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="Think Bee API",
        version="0.1.0",
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Retry-After"],
    )
    application.add_exception_handler(AppError, app_error_handler)
    application.add_exception_handler(RequestValidationError, validation_error_handler)
    application.include_router(auth_router, prefix="/api/v1")
    application.include_router(users_router, prefix="/api/v1")
    application.include_router(farms_router, prefix="/api/v1")
    application.include_router(records_router, prefix="/api/v1")
    application.include_router(scans_router, prefix="/api/v1")
    application.include_router(assistant_router, prefix="/api/v1")
    application.include_router(briefings_router, prefix="/api/v1")
    application.include_router(chat_router, prefix="/api/v1")

    @application.get(
        "/health/live",
        response_model=HealthResponse,
        summary="Check that the API process is running",
    )
    async def health_live() -> HealthResponse:
        return HealthResponse(status="ok")

    @application.get(
        "/health/ready",
        response_model=HealthResponse,
        summary="Check that the API is ready to receive requests",
        responses={
            503: {"model": ErrorResponse, "description": "Account database or schema unavailable"}
        },
    )
    async def health_ready() -> HealthResponse:
        await check_account_store()
        return HealthResponse(status="ready")

    return application


app = create_app()
