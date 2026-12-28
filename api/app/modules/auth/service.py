from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import AuthenticatedIdentity, require_authenticated_identity
from app.db.session import get_session
from app.modules.auth.schemas import BootstrapResponse
from app.modules.users.models import ChatProfile
from app.modules.users.schemas import ProfileResponse, UserResponse
from app.modules.users.service import bootstrap_user, get_active_user


async def bootstrap_account(
    identity: AuthenticatedIdentity, session: AsyncSession, settings: Settings
) -> BootstrapResponse:
    user, is_new = await bootstrap_user(
        session,
        identity.supabase_user_id,
        max_attempts=settings.farmer_id_max_attempts,
        default_locale=settings.default_locale,
    )
    profile = await session.get(ChatProfile, user.id)
    return BootstrapResponse(
        user=user,
        profile=ProfileResponse.model_validate(profile) if profile is not None else None,
        is_new=is_new,
    )


async def require_current_user(
    request: Request,
    identity: Annotated[AuthenticatedIdentity, Depends(require_authenticated_identity)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> UserResponse:
    """Shared guard for protected application routes after bootstrap."""
    # Hold the account row lock through each write transaction, including deletion.
    return await get_active_user(
        session, identity.supabase_user_id, lock=request.method not in {"GET", "HEAD", "OPTIONS"}
    )


async def get_current_user_id(
    user: Annotated[UserResponse, Depends(require_current_user)],
) -> UUID:
    """Extract the current user's ID from the authenticated user."""
    return user.id
