from asyncio import run
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from app.core.config import get_settings
from app.db.models import Base
from app.modules.chat.models import ChatMessage, ChatSpace, ChatSpaceMember  # noqa: F401 -- register tables
from app.modules.farms.models import Farm, FarmUnit  # noqa: F401 -- register tables
from app.modules.records.models import Record  # noqa: F401 -- register tables
from app.modules.users.models import User  # noqa: F401 -- register tables for Alembic

config = context.config
config.set_main_option("sqlalchemy.url", get_settings().database_url)

if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)

    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


provided_connection = config.attributes.get("connection")
if provided_connection is not None:
    do_run_migrations(provided_connection)
elif context.is_offline_mode():
    run_migrations_offline()
else:
    run(run_migrations_online())
