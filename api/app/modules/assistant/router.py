"""Assistant router."""

from collections.abc import AsyncIterator
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorResponse
from app.core.rate_limits import enforce_guest_quota
from app.db.session import get_session
from app.modules.assistant.schemas import (
    AnswerResult,
    GuestQuestion,
    MessageCreate,
    MessageResponse,
    QuestionRequest,
    ThreadCreate,
    ThreadResponse,
)
from app.modules.assistant.service import AssistantService
from app.modules.auth.service import get_current_user_id
from app.providers.ai import GeminiProvider

router = APIRouter(prefix="/assistant", tags=["assistant"])


def get_assistant_service() -> AssistantService:
    """Use the same Vertex provider as scan follow-ups."""
    return AssistantService(GeminiProvider())


@router.post(
    "/guest/ask",
    response_model=AnswerResult,
    summary="Ask a standalone guest question",
    responses={
        404: {"model": ErrorResponse, "description": "Guest assistant is disabled"},
        422: {"model": ErrorResponse, "description": "Invalid question"},
        429: {
            "model": ErrorResponse,
            "description": "Guest quota reached",
            "headers": {
                "Retry-After": {
                    "description": "Seconds before retrying",
                    "schema": {"type": "integer"},
                }
            },
        },
        503: {"model": ErrorResponse, "description": "Guest assistant or AI unavailable"},
    },
)
async def ask_guest(
    req: GuestQuestion,
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
    service: AssistantService = Depends(get_assistant_service),
) -> AnswerResult:
    """Answer from the submitted text with no account or saved conversation."""
    if not settings.guest_assistant_enabled:
        raise AppError(
            status_code=404,
            code="guest_disabled",
            message="The guest assistant is not enabled.",
        )
    await enforce_guest_quota(
        getattr(request.app.state, "guest_assistant_redis", None),
        request.client.host if request.client else None,
        settings,
    )
    response.headers["Cache-Control"] = "no-store"
    return await service.answer_guest(req.text)


@router.post("/threads", response_model=ThreadResponse, status_code=status.HTTP_201_CREATED)
async def create_thread(
    req: ThreadCreate,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> ThreadResponse:
    """Create a new assistant thread."""
    try:
        return await service.create_thread(db, user_id, req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid farm or unit") from exc


@router.get("/threads", response_model=list[ThreadResponse])
async def list_threads(
    cursor: UUID | None = None,
    limit: int = Query(50, ge=1, le=50),
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> list[ThreadResponse]:
    """List assistant threads for the current user."""
    try:
        threads = await service.list_threads(db, user_id, cursor, limit)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Thread not found") from exc
    return [ThreadResponse.model_validate(t) for t in threads]


@router.get("/threads/{thread_id}", response_model=ThreadResponse)
async def get_thread(
    thread_id: UUID,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> ThreadResponse:
    """Load an owned conversation, including its scan link."""
    thread = await service.get_thread(db, thread_id, user_id)
    if thread is None:
        raise HTTPException(status_code=404, detail="Thread not found")
    return ThreadResponse.model_validate(thread)


@router.get("/threads/{thread_id}/messages", response_model=list[MessageResponse])
async def list_messages(
    thread_id: UUID,
    before: UUID | None = None,
    limit: int = Query(50, ge=1, le=50),
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> list[MessageResponse]:
    """Load the latest message page in chronological order; before loads earlier history."""
    try:
        rows = await service.messages(db, thread_id, user_id, before, limit)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Conversation not found") from exc
    return [MessageResponse.model_validate(row) for row in rows]


@router.post("/threads/{thread_id}/messages", response_model=AnswerResult)
async def send_message(
    thread_id: UUID,
    req: MessageCreate,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> AnswerResult:
    """Send a message and get an answer."""
    try:
        return await service.send_message(
            db,
            thread_id,
            user_id,
            QuestionRequest(
                text=req.text,
                image_keys=req.image_keys,
                thread_id=thread_id,
                client_id=req.client_id,
            ),
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e


@router.post("/threads/{thread_id}/messages/stream")
async def stream_message(
    thread_id: UUID,
    req: MessageCreate,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> StreamingResponse:
    """Stream an answer for a message (SSE)."""
    try:
        answer = await service.send_message(
            db,
            thread_id,
            user_id,
            QuestionRequest(
                text=req.text,
                image_keys=req.image_keys,
                thread_id=thread_id,
                client_id=req.client_id,
            ),
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Thread not found") from exc

    async def event_generator() -> AsyncIterator[str]:
        yield "".join(f"data: {line}\n" for line in answer.answer.splitlines()) + "\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/messages/{message_id}/feedback", response_model=MessageResponse)
async def submit_feedback(
    message_id: UUID,
    value: Literal["up", "down"],
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> MessageResponse:
    """Submit feedback on an assistant message."""
    msg = await service.submit_feedback(db, message_id, user_id, value)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    return MessageResponse.model_validate(msg)
