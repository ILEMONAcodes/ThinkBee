from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base, TimestampMixin


class Record(Base, TimestampMixin):
    __tablename__ = "records"
    __table_args__ = (
        UniqueConstraint("user_id", "client_id", name="uq_records_user_id_client_id"),
        Index("ix_records_user_id_occurred_at", "user_id", "occurred_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    farm_id: Mapped[UUID | None] = mapped_column(ForeignKey("farms.id", ondelete="SET NULL"))
    unit_id: Mapped[UUID | None] = mapped_column(ForeignKey("farm_units.id", ondelete="SET NULL"))
    scan_id: Mapped[UUID | None] = mapped_column(ForeignKey("scans.id", ondelete="SET NULL"))
    client_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    note: Mapped[str] = mapped_column(Text)
    type: Mapped[str] = mapped_column(String(32))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="saved", server_default="saved")
