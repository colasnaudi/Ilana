"""Logique des estimations : création (avec cache), lecture, chargement des arbres."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np
from geoalchemy2.shape import from_shape, to_shape
from rq import Queue
from shapely.geometry import mapping, shape
from sqlalchemy import select
from sqlalchemy.orm import Session
from sylva_core import PIPELINE_VERSION
from sylva_core.estimation import EstimationInput, estimate
from sylva_core.estimation.schemas import SpeciesConfig
from sylva_db.geometry import cache_key, to_multipolygon
from sylva_db.models import Estimation, Run, RunStatus, Tree
from sylva_geodata.cadastre import CadastreClient
from sylva_geodata.geom import to_l93, to_wgs84

from api.errors import api_error
from api.schemas import (
    DISCLAIMER,
    ApiError,
    EstimationCreate,
    EstimationOut,
    EstimationParamsIn,
    Indicators,
    RunSummary,
)
from api.settings import Settings

TREE_FIELDS = ("id", "x", "y", "z_ground", "height", "crown_area_m2", "crown_diameter_m", "regen")


def resolve_geometry(body: EstimationCreate, cadastre: CadastreClient):
    """Géométrie Lambert-93 (MultiPolygon) et identifiant de parcelle éventuel."""
    idu = body.parcel_idu
    if body.geometry is not None:
        try:
            geom = shape(body.geometry)
        except Exception as exc:
            raise api_error(422, "invalid_geometry", "Géométrie GeoJSON invalide.") from exc
    else:
        assert body.parcel is not None
        p = cadastre.search(body.parcel.insee, body.parcel.section, body.parcel.numero)
        if p is None:
            raise api_error(404, "parcel_not_found", "Aucune parcelle ne correspond.")
        geom, idu = shape(p.geometry), p.idu
    try:
        l93 = to_multipolygon(to_l93(geom))
    except ValueError as exc:
        raise api_error(422, "invalid_geometry", str(exc)) from exc
    if l93.is_empty or l93.area <= 0:
        raise api_error(422, "invalid_geometry", "La géométrie a une surface nulle.")
    return l93, idu


def create_estimation(
    s: Session,
    queue: Queue,
    body: EstimationCreate,
    cadastre: CadastreClient,
    species: SpeciesConfig,
    settings: Settings,
) -> Estimation:
    if body.params.species not in species.species:
        raise api_error(422, "unknown_species", f"Essence inconnue : {body.params.species}")
    geom, idu = resolve_geometry(body, cadastre)
    area_ha = geom.area / 1e4
    if area_ha > settings.max_area_ha:
        raise api_error(
            422,
            "parcel_too_large",
            f"La surface ({area_ha:.0f} ha) dépasse la limite de {settings.max_area_ha:.0f} ha.",
        )
    group = species.species[body.params.species].group
    key = cache_key(geom, PIPELINE_VERSION, body.source, group)
    stale_before = datetime.now(UTC) - timedelta(seconds=settings.stale_run_s)
    run = s.scalars(
        select(Run)
        .where(Run.cache_key == key, Run.status.in_(RunStatus.ACTIVE))
        .order_by(Run.created_at.desc())
    ).first()
    if run is not None and run.status != RunStatus.DONE and run.updated_at < stale_before:
        run = None  # traitement abandonné (worker arrêté) : on relance
    cached = run is not None
    if run is None:
        run = Run(
            cache_key=key,
            status=RunStatus.QUEUED,
            stage="file",
            pct=0.0,
            geometry=from_shape(geom, srid=2154),
            area_ha=area_ha,
            pipeline_version=PIPELINE_VERSION,
            source=body.source,
            species_group=group,
        )
        s.add(run)
        s.flush()
    est = Estimation(
        run_id=run.id,
        parcel_idu=idu,
        params=body.params.model_dump(mode="json"),
        cached=cached,
    )
    s.add(est)
    s.commit()
    if not cached:
        queue.enqueue(
            "worker.jobs.process_run",
            str(run.id),
            job_id=f"run-{run.id}",
            job_timeout=settings.job_timeout_s,
            result_ttl=86400,
        )
    s.refresh(est)
    return est


def load_trees(s: Session, run_id: uuid.UUID, after_id: int = -1) -> dict[str, np.ndarray]:
    rows = s.execute(
        select(*(getattr(Tree, f) for f in TREE_FIELDS))
        .where(Tree.run_id == run_id, Tree.id > after_id)
        .order_by(Tree.id)
    ).all()
    if not rows:
        return {f: np.empty(0) for f in TREE_FIELDS}
    cols = list(zip(*rows, strict=True))
    return {f: np.asarray(cols[i]) for i, f in enumerate(TREE_FIELDS)}


def trees_to_columns(t: dict[str, np.ndarray]) -> dict[str, Any]:
    return {
        "count": len(t["id"]),
        "id": t["id"].astype(int).tolist(),
        "regen": t["regen"].astype(bool).tolist(),
        **{
            f: np.round(t[f].astype(float), 2).tolist()
            for f in TREE_FIELDS
            if f not in ("id", "regen")
        },
    }


def compute_indicators(s: Session, est: Estimation, species: SpeciesConfig) -> Indicators | None:
    if est.run.status != RunStatus.DONE:
        return None
    t = load_trees(s, est.run_id)
    params = EstimationParamsIn.model_validate(est.params)
    res = estimate(
        EstimationInput.model_validate(
            {
                "trees": {
                    "height": t["height"].tolist(),
                    "crown_diameter_m": t["crown_diameter_m"].tolist(),
                    "regen": t["regen"].astype(bool).tolist(),
                },
                "area_ha": est.run.area_ha,
                "params": params.model_dump(),
            }
        ),
        species,
    )
    return Indicators.model_validate(res.model_dump(exclude={"per_tree"}))


def to_out(s: Session, est: Estimation, species: SpeciesConfig) -> EstimationOut:
    run = est.run
    geom_l93 = to_shape(run.geometry)
    error = None
    if run.status == RunStatus.ERROR:
        error = ApiError(code=run.error_code or "internal", message=run.error_message or "")
    return EstimationOut(
        id=est.id,
        run_id=run.id,
        status=run.status,
        stage=run.stage,
        pct=run.pct,
        cached=est.cached,
        created_at=est.created_at,
        parcel_idu=est.parcel_idu,
        params=EstimationParamsIn.model_validate(est.params),
        area_ha=run.area_ha,
        geometry=mapping(to_wgs84(geom_l93)),
        geometry_l93=mapping(geom_l93),
        summary=RunSummary.model_validate(run.summary) if run.summary else None,
        indicators=compute_indicators(s, est, species),
        error=error,
        disclaimer=DISCLAIMER,
    )
