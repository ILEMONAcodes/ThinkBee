from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.schemas import InputModel, PatchModel


class UserResponse(BaseModel):
    """Private account summary; never includes Supabase claims or credentials."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: UUID
    farmer_id: str = Field(pattern=r"^TB-[0-9A-HJKMNP-TV-Z]{8}$")
    status: Literal["active", "suspended", "deleted"]
    is_think_bee_admin: bool
    locale: str
    last_seen_at: datetime | None
    created_at: datetime
    updated_at: datetime


class UserPatch(InputModel):
    locale: str = Field(min_length=2, max_length=16)


class ProfilePatch(PatchModel):
    display_name: str | None = Field(
        default=None, min_length=3, max_length=30, pattern="^[A-Za-z0-9._-]+$"
    )
    full_name: str | None = Field(default=None, min_length=1, max_length=80)
    bio: str | None = Field(default=None, max_length=280)
    area_state: str | None = Field(default=None, min_length=1, max_length=80)
    area_lga: str | None = Field(default=None, min_length=1, max_length=100)
    country_code: str | None = Field(default=None, min_length=2, max_length=2, pattern="^[A-Z]{2}$")
    experience_level: (
        Literal["starter", "beginner", "intermediate", "experienced", "commercial", "other"] | None
    ) = None
    hive_count: int | None = Field(default=None, ge=0, le=1_000_000)
    organization: str | None = Field(default=None, max_length=160)
    show_experience: bool | None = None
    show_hive_count: bool | None = None
    show_organization: bool | None = None
    community_welcome_seen: bool | None = None
    show_crops: bool | None = None
    show_hive_type: bool | None = None

    @field_validator(
        "display_name",
        "full_name",
        "bio",
        "country_code",
        "experience_level",
        "hive_count",
        "show_experience",
        "show_hive_count",
        "show_organization",
        "community_welcome_seen",
        "show_crops",
        "show_hive_type",
    )
    @classmethod
    def reject_null(cls, value: str | bool | int | None) -> str | bool | int:
        if value is None:
            raise ValueError("This field cannot be empty.")
        return value


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    display_name: str
    full_name: str
    photo_key: str | None
    bio: str
    area_state: str | None
    area_lga: str | None
    country_code: str
    experience_level: Literal[
        "starter", "beginner", "intermediate", "experienced", "commercial", "other"
    ]
    hive_count: int
    organization: str | None
    show_experience: bool
    show_hive_count: bool
    show_organization: bool
    community_welcome_seen: bool
    show_crops: bool
    show_hive_type: bool
    created_at: datetime
    updated_at: datetime


class CommunityProfileResponse(BaseModel):
    """Public chat identity with optional details already filtered by privacy settings."""

    display_name: str
    photo_key: str | None
    country_code: str
    experience_level: str | None
    hive_count: int | None
    organization: str | None


class DeletionResponse(BaseModel):
    status: Literal["pending", "completed"]
    requested_at: datetime
    completed_at: datetime | None
