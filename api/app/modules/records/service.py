from uuid import UUID, uuid4

from sqlalchemy import literal, select, tuple_, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Scan
from app.modules.records.models import Record
from app.modules.records.schemas import RecordCreate, RecordResponse, TimelineItem, TimelinePage
from app.modules.scans.schemas import ScanDetail
from app.modules.scans.service import ScanService


class RecordService:
    async def timeline(
        self, db: AsyncSession, user_id: UUID, cursor: str | None, limit: int
    ) -> TimelinePage:
        history = union_all(
            select(
                Scan.id.label("id"),
                Scan.created_at.label("event_at"),
                literal("scan").label("kind"),
            ).where(Scan.user_id == user_id),
            select(
                Record.id.label("id"),
                Record.occurred_at.label("event_at"),
                literal("log").label("kind"),
            ).where(Record.user_id == user_id),
        ).subquery()
        query = select(history)
        if cursor:
            kind, raw_id = cursor.split(":", 1)
            anchor_id = UUID(raw_id)
            if kind == "scan":
                scan = await db.scalar(
                    select(Scan).where(Scan.id == anchor_id, Scan.user_id == user_id)
                )
                if scan is None:
                    raise LookupError("Entry not found")
                date = scan.created_at
            else:
                date = (await self.get(db, user_id, anchor_id)).occurred_at
            query = query.where(
                tuple_(history.c.event_at, history.c.kind, history.c.id)
                < tuple_(date, kind, anchor_id)
            )
        rows = list(
            await db.execute(
                query.order_by(
                    history.c.event_at.desc(), history.c.kind.desc(), history.c.id.desc()
                ).limit(limit + 1)
            )
        )
        page = rows[:limit]
        ids = [row.id for row in page]
        scans = {
            scan.id: scan
            for scan in await db.scalars(
                select(Scan).where(Scan.user_id == user_id, Scan.id.in_(ids))
            )
        }
        records = {
            record.id: record
            for record in await db.scalars(
                select(Record).where(Record.user_id == user_id, Record.id.in_(ids))
            )
        }
        items = [
            TimelineItem(
                kind=row.kind,
                id=row.id,
                occurred_at=row.event_at,
                scan=ScanDetail.model_validate(scans[row.id]) if row.kind == "scan" else None,
                record=RecordResponse.model_validate(records[row.id])
                if row.kind == "log"
                else None,
            )
            for row in page
        ]
        next_cursor = f"{page[-1].kind}:{page[-1].id}" if len(rows) > limit else None
        return TimelinePage(items=items, next_cursor=next_cursor)

    async def get(self, db: AsyncSession, user_id: UUID, record_id: UUID) -> Record:
        record = await db.scalar(
            select(Record).where(Record.user_id == user_id, Record.id == record_id)
        )
        if record is None:
            raise LookupError("Record not found")
        return record

    async def list(
        self, db: AsyncSession, user_id: UUID, cursor: UUID | None, limit: int
    ) -> list[Record]:
        query = select(Record).where(Record.user_id == user_id)
        if cursor:
            anchor = await self.get(db, user_id, cursor)
            query = query.where(
                tuple_(Record.occurred_at, Record.id) < tuple_(anchor.occurred_at, anchor.id)
            )
        return list(
            await db.scalars(
                query.order_by(Record.occurred_at.desc(), Record.id.desc()).limit(limit)
            )
        )

    async def save(
        self, db: AsyncSession, user_id: UUID, req: RecordCreate, record_id: UUID | None = None
    ) -> RecordResponse:
        if record_id is None:
            existing = await db.scalar(
                select(Record).where(Record.user_id == user_id, Record.client_id == req.client_id)
            )
            if existing:
                return RecordResponse.model_validate(existing)
        await ScanService.validate_farm(db, user_id, req.farm_id, req.unit_id)
        if req.scan_id:
            scan = await db.scalar(
                select(Scan).where(
                    Scan.id == req.scan_id, Scan.user_id == user_id, Scan.status == "done"
                )
            )
            if scan is None:
                raise ValueError("Scan not available")
        record = (
            await self.get(db, user_id, record_id)
            if record_id
            else Record(id=uuid4(), user_id=user_id, client_id=req.client_id)
        )
        for name in ("title", "note", "type", "occurred_at", "farm_id", "unit_id", "scan_id"):
            setattr(record, name, getattr(req, name))
        record.source = "scan" if req.scan_id else "manual"
        record.status = "saved"
        db.add(record)
        await db.flush()
        await db.refresh(record)
        response = RecordResponse.model_validate(record)
        await db.commit()
        return response
