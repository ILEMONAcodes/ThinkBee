"""Add global community identities, privacy controls, and welcome state."""

import sqlalchemy as sa
from alembic import op

revision = "20261226_0006"
down_revision = "20261130_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "chat_profiles", sa.Column("full_name", sa.String(80), server_default="", nullable=False)
    )
    op.add_column(
        "chat_profiles",
        sa.Column("country_code", sa.String(2), server_default="NG", nullable=False),
    )
    op.add_column(
        "chat_profiles",
        sa.Column("experience_level", sa.String(24), server_default="beginner", nullable=False),
    )
    op.add_column(
        "chat_profiles", sa.Column("hive_count", sa.Integer(), server_default="0", nullable=False)
    )
    op.add_column("chat_profiles", sa.Column("organization", sa.String(160), nullable=True))
    op.add_column(
        "chat_profiles",
        sa.Column("show_experience", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "chat_profiles",
        sa.Column("show_hive_count", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "chat_profiles",
        sa.Column("show_organization", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "chat_profiles",
        sa.Column("community_welcome_seen", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.create_check_constraint(
        "ck_chat_profiles_experience_level",
        "chat_profiles",
        "experience_level IN ('starter', 'beginner', 'intermediate', 'experienced', "
        "'commercial', 'other')",
    )
    op.create_check_constraint(
        "ck_chat_profiles_hive_count", "chat_profiles", "hive_count >= 0 AND hive_count <= 1000000"
    )

    # Move the old public name into the private field and give existing profiles
    # an anonymous, deterministic nickname so registration names stay private.
    op.execute(
        sa.text(
            """UPDATE chat_profiles
               SET full_name = COALESCE(NULLIF(trim(full_name), ''), trim(display_name)),
                   display_name = 'Member' || rtrim(
                       replace(
                           replace(encode(uuid_send(user_id), 'base64'), '+', '-'), '/', '_'
                       ), '='
                   )"""
        )
    )
    op.create_index(
        "uq_chat_profiles_display_name_ci",
        "chat_profiles",
        [sa.text("lower(btrim(display_name))")],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_chat_profiles_display_name_ci", table_name="chat_profiles")
    op.drop_constraint("ck_chat_profiles_hive_count", "chat_profiles", type_="check")
    op.drop_constraint("ck_chat_profiles_experience_level", "chat_profiles", type_="check")
    for column in (
        "community_welcome_seen",
        "show_organization",
        "show_hive_count",
        "show_experience",
        "organization",
        "hive_count",
        "experience_level",
        "country_code",
        "full_name",
    ):
        op.drop_column("chat_profiles", column)
