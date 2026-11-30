from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.service import get_current_user_id
from app.modules.records.schemas import RecordCreate, RecordResponse, TimelinePage
from app.modules.records.service import RecordService

router = APIRouter(prefix="/records", tags=["records"])


@router.get(
    "/timeline",
    response_model=TimelinePage,
    summary="Page scans and confirmed logs together in date order",
)
async def timeline(
    cursor: str | None = Query(None, max_length=42, pattern=r"^(scan|log):[0-9a-fA-F-]{36}$"),
    limit: int = Query(25, ge=1, le=50),
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> TimelinePage:
    try:
        return await RecordService().timeline(db, user, cursor, limit)
    except (ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail="Entry not found") from exc


@router.get(
    "", response_model=list[RecordResponse], summary="List the caller's confirmed field logs"
)
async def list_records(
    cursor: UUID | None = None,
    limit: int = Query(50, ge=1, le=50),
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> list[RecordResponse]:
    try:
        rows = await RecordService().list(db, user, cursor, limit)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Record not found") from exc
    return [RecordResponse.model_validate(row) for row in rows]


@router.post(
    "",
    response_model=RecordResponse,
    status_code=201,
    summary="Save a field log only after farmer confirmation",
)
async def create_record(
    req: RecordCreate,
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> RecordResponse:
    try:
        return await RecordService().save(db, user, req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Check the farm, unit and scan") from exc


@router.get("/{record_id}", response_model=RecordResponse, summary="Open an owned field log")
async def get_record(
    record_id: UUID,
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> RecordResponse:
    try:
        return RecordResponse.model_validate(await RecordService().get(db, user, record_id))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Record not found") from exc


@router.put("/{record_id}", response_model=RecordResponse, summary="Confirm an edited field log")
async def edit_record(
    record_id: UUID,
    req: RecordCreate,
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> RecordResponse:
    try:
        return await RecordService().save(db, user, req, record_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Record not found") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Check the farm, unit and scan") from exc


@router.delete("/{record_id}", status_code=204, summary="Delete an owned field log")
async def delete_record(
    record_id: UUID,
    db: AsyncSession = Depends(get_session),
    user: UUID = Depends(get_current_user_id),
) -> Response:
    try:
        await db.delete(await RecordService().get(db, user, record_id))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Record not found") from exc
    await db.commit()
    return Response(status_code=204)
