from functools import lru_cache

from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", populate_by_name=True
    )

    app_env: str = "local"
    database_url: str = "postgresql+asyncpg://thinkbee:thinkbee@localhost:5432/thinkbee"
    database_connect_timeout_seconds: float = Field(default=10, gt=0, le=60)
    readiness_timeout_seconds: float = Field(default=5, gt=0, le=30)
    redis_url: str = "redis://localhost:6379/0"
    upstash_redis_rest_url: str = ""
    upstash_redis_rest_token: SecretStr = SecretStr("")
    allowed_origins: str = "http://localhost:3000"
    supabase_url: str = ""
    supabase_jwt_audience: str = "authenticated"
    supabase_jwt_issuer: str = ""
    supabase_jwt_algorithms: str = "ES256,RS256,EdDSA"
    supabase_required_role: str = "authenticated"
    supabase_jwks_cache_ttl_seconds: int = Field(default=300, ge=60, le=3600)
    supabase_jwks_timeout_seconds: float = Field(default=5.0, gt=0, le=30)
    supabase_jwt_leeway_seconds: int = Field(default=30, ge=0, le=300)
    supabase_service_role_key: SecretStr = SecretStr("")
    farmer_id_max_attempts: int = Field(default=5, ge=1, le=20)
    default_locale: str = "en-NG"
    supported_locales: str = "en-NG"
    max_farms_per_user: int = Field(default=20, ge=1, le=1000)
    max_units_per_farm: int = Field(default=200, ge=1, le=10000)
    page_size: int = Field(default=50, ge=1, le=100)
    max_page_size: int = Field(default=100, ge=1, le=1000)
    supabase_admin_timeout_seconds: float = Field(default=10, gt=0, le=30)
    deletion_batch_size: int = Field(default=25, ge=1, le=100)
    deletion_retry_seconds: int = Field(default=60, ge=1, le=3600)
    deletion_max_retry_seconds: int = Field(default=3600, ge=1, le=86400)
    deletion_job_timeout_seconds: int = Field(default=3600, ge=60, le=86400)
    google_cloud_project: str = Field(
        default="thinkbee1",
        validation_alias=AliasChoices("GOOGLE_CLOUD_PROJECT", "GCP_PROJECT_ID"),
        pattern=r"^[a-z][a-z0-9-]{4,61}[a-z0-9]$",
    )
    google_cloud_location: str = Field(
        default="global",
        validation_alias=AliasChoices("GOOGLE_CLOUD_LOCATION", "VERTEX_LOCATION"),
        pattern=r"^[a-z][a-z0-9-]*$",
    )
    google_application_credentials: str = ""
    guest_assistant_enabled: bool = False
    guest_assistant_ip_hash_secret: SecretStr = SecretStr("")
    guest_assistant_hourly_limit: int = Field(default=5, ge=1)
    guest_assistant_daily_limit: int = Field(default=100, ge=1)
    guest_assistant_redis_timeout_seconds: float = Field(default=8, gt=0, le=15)
    ai_history_messages: int = Field(default=20, ge=2, le=100)
    ai_history_chars: int = Field(default=16000, ge=1000, le=100000)
    gemini_model: str = "gemini-3.8-flash"
    s3_endpoint: str = "http://localhost:9000"
    s3_bucket: str = "thinkbee"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    scan_photo_limit_bytes: int = Field(default=4_000_000, ge=1, le=10_000_000)
    s3_region: str = "auto"

    @property
    def allowed_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def normalized_supabase_url(self) -> str:
        return self.supabase_url.rstrip("/")

    @property
    def effective_supabase_jwt_issuer(self) -> str:
        return self.supabase_jwt_issuer or f"{self.normalized_supabase_url}/auth/v1"

    @property
    def supabase_jwks_url(self) -> str:
        return f"{self.normalized_supabase_url}/auth/v1/.well-known/jwks.json"

    @property
    def supabase_jwt_algorithm_list(self) -> list[str]:
        return [
            algorithm.strip()
            for algorithm in self.supabase_jwt_algorithms.split(",")
            if algorithm.strip()
        ]

    @property
    def S3_BUCKET(self) -> str:
        return self.s3_bucket

    @property
    def GEMINI_MODEL(self) -> str:
        return self.gemini_model


@lru_cache
def get_settings() -> Settings:
    return Settings()
