"""Tables.

- runs : résultat du pipeline LiDAR pour une géométrie (unité de cache).
- estimations : demande d'un utilisateur = un run + des paramètres d'estimation.
- trees : arbres détectés d'un run.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from geoalchemy2 import Geometry
from sqlalchemy import (
    Computed,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class RunStatus:
    QUEUED = "queued"
    RUNNING = "running"
    DONE = "done"
    ERROR = "error"
    ACTIVE = (QUEUED, RUNNING, DONE)  # états réutilisables par le cache


class Run(Base):
    __tablename__ = "runs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    cache_key: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(16), default=RunStatus.QUEUED)
    stage: Mapped[str | None] = mapped_column(String(32))
    pct: Mapped[float] = mapped_column(Float, default=0.0)
    geometry = mapped_column(Geometry("MULTIPOLYGON", srid=2154), nullable=False)
    area_ha: Mapped[float] = mapped_column(Float)
    pipeline_version: Mapped[str] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(String(16))
    species_group: Mapped[str] = mapped_column(String(16))
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    error_code: Mapped[str | None] = mapped_column(String(64))
    error_message: Mapped[str | None] = mapped_column(Text)
    # MNT sous-échantillonné : float32 petit-boutiste, ligne 0 au nord.
    terrain: Mapped[bytes | None] = mapped_column(LargeBinary)
    terrain_meta: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    estimations: Mapped[list["Estimation"]] = relationship(back_populates="run")


class Estimation(Base):
    __tablename__ = "estimations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    parcel_idu: Mapped[str | None] = mapped_column(String(14))
    params: Mapped[dict[str, Any]] = mapped_column(JSONB)
    cached: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    run: Mapped[Run] = relationship(back_populates="estimations")


class Tree(Base):
    __tablename__ = "trees"

    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # rang dans le run
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)
    z_ground: Mapped[float] = mapped_column(Float)
    height: Mapped[float] = mapped_column(Float)
    crown_area_m2: Mapped[float] = mapped_column(Float)
    crown_diameter_m: Mapped[float] = mapped_column(Float)
    regen: Mapped[bool]
    geom = mapped_column(
        Geometry("POINT", srid=2154, spatial_index=False),
        Computed("ST_SetSRID(ST_MakePoint(x, y), 2154)", persisted=True),
    )

    __table_args__ = (Index("ix_trees_geom", "geom", postgresql_using="gist"),)


TREE_COPY_COLUMNS = (
    "run_id",
    "id",
    "x",
    "y",
    "z_ground",
    "height",
    "crown_area_m2",
    "crown_diameter_m",
    "regen",
)
