from pydantic import BaseModel

from app.modules.users.schemas import ProfileResponse, UserResponse


class BootstrapResponse(BaseModel):
    user: UserResponse
    profile: ProfileResponse | None
    is_new: bool
