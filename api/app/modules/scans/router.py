"""Scan router."""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_session
from app.modules.assistant.schemas import AnswerResult, QuestionRequest, ThreadResponse
from app.modules.assistant.service import AssistantService
from app.modules.auth.service import get_current_user_id
from app.modules.scans.schemas import ScanDetail, ScanPhotoResponse, ScanRequest, ScanResponse
from app.modules.scans.service import ScanService
from app.providers.ai import GeminiProvider
from app.providers.storage.scan_images import InvalidScanPhoto, ScanPhotoStorage

router = APIRouter(prefix="/scans", tags=["scans"])
logger = logging.getLogger(__name__)


def get_scan_service() -> ScanService:
    return ScanService(GeminiProvider())


def get_assistant_service() -> AssistantService:
    return AssistantService(GeminiProvider())


@router.post(
    "/photos",
    response_model=ScanPhotoResponse,
    status_code=status.HTTP_201_CREATED,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            },
        }
    },
)
async def upload_scan_photo(
    request: Request,
    user_id: UUID = Depends(get_current_user_id),
    storage: ScanPhotoStorage = Depends(ScanPhotoStorage),
) -> ScanPhotoResponse:
    photo = bytearray()
    async for chunk in request.stream():
        if len(photo) + len(chunk) > get_settings().scan_photo_limit_bytes:
            raise HTTPException(status_code=413, detail="Photo is too large")
        photo.extend(chunk)
    try:
        return ScanPhotoResponse(key=await storage.save(user_id, bytes(photo)))
    except InvalidScanPhoto as exc:
        raise HTTPException(status_code=415, detail="Unsupported photo") from exc
    except Exception as exc:
        logger.warning("Scan photo upload failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Photo storage unavailable") from exc


@router.post("", response_model=ScanResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_scan(
    req: ScanRequest,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: ScanService = Depends(get_scan_service),
) -> ScanResponse:
    """Create a new scan job."""
    try:
        return await service.create_scan(db, user_id, req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/{scan_id}", response_model=ScanDetail)
async def get_scan(
    scan_id: UUID,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: ScanService = Depends(get_scan_service),
) -> ScanDetail:
    """Get a scan by ID."""
    scan = await service.get_scan(db, scan_id, user_id)
    if not scan:
        raise HTTPException(status_code=404, detail="Scan not found")
    return ScanDetail.model_validate(scan)


@router.get("", response_model=list[ScanDetail])
async def list_scans(
    cursor: UUID | None = None,
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: ScanService = Depends(get_scan_service),
) -> list[ScanDetail]:
    """List scans for the current user."""
    scans = await service.list_scans(db, user_id, cursor, limit)
    return [ScanDetail.model_validate(s) for s in scans]


@router.post("/{scan_id}/chat", response_model=AnswerResult)
async def chat_about_scan(
    scan_id: UUID,
    req: QuestionRequest,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    scan_service: ScanService = Depends(get_scan_service),
    assistant_service: AssistantService = Depends(get_assistant_service),
) -> AnswerResult:
    """Chat with AI about a specific scan result."""
    scan = await scan_service.get_scan(db, scan_id, user_id)
    if not scan:
        raise HTTPException(status_code=404, detail="Scan not found")

    try:
        thread = await assistant_service.scan_thread(db, user_id, scan_id)
        if req.thread_id is not None and req.thread_id != thread.id:
            raise HTTPException(status_code=422, detail="Conversation does not belong to this scan")
        return await assistant_service.send_message(db, thread.id, user_id, req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Conversation not found") from exc


@router.post("/{scan_id}/conversation", response_model=ThreadResponse)
async def scan_conversation(
    scan_id: UUID,
    db: AsyncSession = Depends(get_session),
    user_id: UUID = Depends(get_current_user_id),
    service: AssistantService = Depends(get_assistant_service),
) -> ThreadResponse:
    """Open the single private conversation linked to a completed scan."""
    try:
        return await service.scan_thread(db, user_id, scan_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Scan not found") from exc
