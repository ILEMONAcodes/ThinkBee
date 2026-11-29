import logging
from io import StringIO

import pytest
from alembic import command
from alembic.config import Config

from app.core.config import Settings


def test_migrations_keep_existing_application_loggers_enabled(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.core.config.get_settings", lambda: Settings(_env_file=None))
    logger = logging.getLogger("app.modules.scans.router")
    monkeypatch.setattr(logger, "disabled", False)
    config = Config("alembic.ini", output_buffer=StringIO())

    # Exercise Alembic's actual environment without connecting to a database.
    command.upgrade(config, "head", sql=True)

    assert not logger.disabled
