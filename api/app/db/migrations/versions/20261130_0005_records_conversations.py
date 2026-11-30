"""Persist scan conversations, retry IDs and confirmed field records."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "20261130_0005"
down_revision = "20261122_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("assistant_threads", sa.Column("scan_id", sa.Uuid(), nullable=True))
    op.add_column("assistant_threads", sa.Column("client_id", sa.Uuid(), nullable=True))
    op.add_column("assistant_threads", sa.Column("title", sa.String(120), nullable=True))
    op.create_foreign_key(
        "fk_assistant_threads_scan_id_scans",
        "assistant_threads",
        "scans",
        ["scan_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_unique_constraint("uq_assistant_threads_scan_id", "assistant_threads", ["scan_id"])
    op.create_unique_constraint(
        "uq_assistant_threads_user_id_client_id", "assistant_threads", ["user_id", "client_id"]
    )
    op.add_column("assistant_messages", sa.Column("client_id", sa.Uuid(), nullable=True))
    op.add_column(
        "assistant_messages",
        sa.Column("state", sa.String(16), nullable=False, server_default="sent"),
    )
    op.add_column("assistant_messages", sa.Column("result", pg.JSONB(), nullable=True))
    op.create_unique_constraint(
        "uq_assistant_messages_thread_id_client_id_role",
        "assistant_messages",
        ["thread_id", "client_id", "role"],
    )
    op.create_table(
        "records",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("farm_id", sa.Uuid(), sa.ForeignKey("farms.id", ondelete="SET NULL")),
        sa.Column("unit_id", sa.Uuid(), sa.ForeignKey("farm_units.id", ondelete="SET NULL")),
        sa.Column("scan_id", sa.Uuid(), sa.ForeignKey("scans.id", ondelete="SET NULL")),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("type", sa.String(32), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="saved"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("user_id", "client_id", name="uq_records_user_id_client_id"),
    )
    op.create_index("ix_records_user_id_occurred_at", "records", ["user_id", "occurred_at"])


def downgrade() -> None:
    op.drop_table("records")
    op.drop_constraint(
        "uq_assistant_messages_thread_id_client_id_role", "assistant_messages", type_="unique"
    )
    for column in ("result", "state", "client_id"):
        op.drop_column("assistant_messages", column)
    op.drop_constraint(
        "uq_assistant_threads_user_id_client_id", "assistant_threads", type_="unique"
    )
    op.drop_constraint("uq_assistant_threads_scan_id", "assistant_threads", type_="unique")
    op.drop_constraint(
        "fk_assistant_threads_scan_id_scans", "assistant_threads", type_="foreignkey"
    )
    for column in ("title", "client_id", "scan_id"):
        op.drop_column("assistant_threads", column)
