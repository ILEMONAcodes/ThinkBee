from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.modules.users.models import ChatProfile, User
from app.modules.users.schemas import (
    CommunityProfileResponse,
    ProfilePatch,
    ProfileResponse,
    UserPatch,
    UserResponse,
)


async def update_user(
    session: AsyncSession, user_id: UUID, data: UserPatch, settings: Settings
) -> UserResponse:
    if data.locale not in {locale.strip() for locale in settings.supported_locales.split(",")}:
        raise AppError(
            status_code=422, code="unsupported_locale", message="Choose a supported language."
        )
    user = await session.get(User, user_id)
    assert user is not None  # require_current_user holds this row until commit.
    user.locale = data.locale
    await session.flush()
    await session.refresh(user)
    response = UserResponse.model_validate(user)
    await session.commit()
    return response


async def get_profile(session: AsyncSession, user_id: UUID) -> ProfileResponse:
    profile = await session.get(ChatProfile, user_id)
    if profile is None:
        raise AppError(
            status_code=404,
            code="profile_not_found",
            message="Add your farmer profile to continue.",
        )
    return ProfileResponse.model_validate(profile)


async def update_profile(
    session: AsyncSession, user_id: UUID, data: ProfilePatch
) -> ProfileResponse:
    profile = await session.scalar(select(ChatProfile).where(ChatProfile.user_id == user_id))
    if profile is None:
        if (
            data.display_name is None
            or data.full_name is None
            or data.country_code is None
            or data.experience_level is None
            or data.hive_count is None
        ):
            raise AppError(
                status_code=422,
                code="profile_details_required",
                message="Complete your community profile.",
            )
        profile = ChatProfile(
            user_id=user_id,
            display_name=data.display_name.strip(),
            full_name=data.full_name.strip(),
            country_code=data.country_code,
            experience_level=data.experience_level,
            hive_count=data.hive_count,
            community_welcome_seen=False,
        )
        session.add(profile)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    if profile.area_lga and not profile.area_state:
        raise AppError(
            status_code=422, code="profile_area_invalid", message="Choose a state for your LGA."
        )
    try:
        await session.flush()
    except IntegrityError as error:
        await session.rollback()
        if "uq_chat_profiles_display_name_ci" in str(error.orig):
            raise AppError(
                status_code=409,
                code="nickname_taken",
                message="That community nickname is already in use. Choose another.",
                fields={"display_name": "nickname_taken"},
            ) from error
        raise
    await session.refresh(profile)
    response = ProfileResponse.model_validate(profile)
    await session.commit()
    return response


async def get_community_profile(session: AsyncSession, user_id: UUID) -> CommunityProfileResponse:
    profile = await session.get(ChatProfile, user_id)
    if profile is None:
        raise AppError(status_code=404, code="profile_not_found", message="Member not found.")
    return CommunityProfileResponse(
        display_name=profile.display_name,
        photo_key=profile.photo_key,
        country_code=profile.country_code,
        experience_level=profile.experience_level if profile.show_experience else None,
        hive_count=profile.hive_count if profile.show_hive_count else None,
        organization=profile.organization if profile.show_organization else None,
    )
