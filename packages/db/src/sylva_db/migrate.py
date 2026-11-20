"""Applique les migrations : python -m sylva_db.migrate"""

import os
from pathlib import Path

from alembic import command
from alembic.config import Config

INI = Path(__file__).resolve().parents[2] / "alembic.ini"


def upgrade(url: str | None = None) -> None:
    cfg = Config(str(INI))
    cfg.set_main_option("sqlalchemy.url", url or os.environ["DATABASE_URL"])
    command.upgrade(cfg, "head")


if __name__ == "__main__":
    upgrade()
