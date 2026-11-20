from collections.abc import Iterable, Sequence
from functools import lru_cache
from typing import Any

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from sylva_db.models import TREE_COPY_COLUMNS


@lru_cache
def engine_for(url: str) -> Engine:
    return create_engine(url, pool_pre_ping=True)


def session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(engine, expire_on_commit=False)


def copy_trees(engine: Engine, rows: Iterable[Sequence[Any]]) -> None:
    """Insertion en masse des arbres via COPY (bien plus rapide que des INSERT)."""
    raw = engine.raw_connection()
    try:
        sql = f"COPY trees ({', '.join(TREE_COPY_COLUMNS)}) FROM STDIN"
        with raw.cursor() as cur, cur.copy(sql) as cp:
            for row in rows:
                cp.write_row(row)
        raw.commit()
    finally:
        raw.close()
