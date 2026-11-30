from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.scans.schemas import ScanDetail


class RecordCreate(BaseModel):
    client_id: UUID
    title: str = Field(min_length=1, max_length=120)
    note: str = Field(max_length=8000)
    type: Literal["observation", "inspection", "treatment", "planting", "harvest", "note"]
    occurred_at: datetime
    farm_id: UUID | None = None
    unit_id: UUID | None = None
    scan_id: UUID | None = None
    confirmed: Literal[True]

    @field_validator("occurred_at")
    @classmethod
    def timezone_required(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("A timezone is required")
        return value

    @field_validator("title")
    @classmethod
    def meaningful_title(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A title is required")
        return value.strip()


class RecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    client_id: UUID
    title: str
    note: str
    type: Literal["observation", "inspection", "treatment", "planting", "harvest", "note"]
    occurred_at: datetime
    farm_id: UUID | None
    unit_id: UUID | None
    scan_id: UUID | None
    source: Literal["manual", "scan"]
    status: Literal["saved"]
    created_at: datetime
    updated_at: datetime


class TimelineItem(BaseModel):
    kind: Literal["scan", "log"]
    id: UUID
    occurred_at: datetime
    scan: ScanDetail | None = None
    record: RecordResponse | None = None


class TimelinePage(BaseModel):
    items: list[TimelineItem]
    next_cursor: str | None
