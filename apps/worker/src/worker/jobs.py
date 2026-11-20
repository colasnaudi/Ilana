"""Fonctions exécutées par RQ. Elles doivent être importables par chemin (worker.jobs.xxx)."""

import json
import logging
import platform
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import numpy as np
from geoalchemy2.shape import to_shape
from redis import Redis
from sqlalchemy import Engine, delete
from sylva_core import PIPELINE_VERSION
from sylva_db.events import channel_for
from sylva_db.models import Run, RunStatus, Tree
from sylva_db.session import copy_trees, engine_for, session_factory
from sylva_geodata.lidar import LidarSource, make_lidar_source
from sylva_geodata.settings import GeodataSettings

from worker.pipeline.config import PipelineConfig, load_config
from worker.pipeline.errors import PipelineError
from worker.pipeline.run import TREE_COLUMNS, Terrain, run_pipeline
from worker.settings import get_settings

log = logging.getLogger(__name__)

PROGRESS_MIN_INTERVAL_S = 0.5


def ping() -> dict[str, str]:
    """Job de diagnostic : prouve qu'un worker consomme la file."""
    return {"pong": "ok", "pipeline_version": PIPELINE_VERSION, "host": platform.node()}


def process_run(
    run_id: str,
    *,
    engine: Engine | None = None,
    redis: Redis | None = None,
    lidar: LidarSource | None = None,
    cfg: PipelineConfig | None = None,
) -> dict[str, Any]:
    """Exécute le pipeline d'un run : progression en base + pub/sub, arbres en base par lots
    (écrits AVANT publication, pour que l'API puisse rejouer sans trou), MNT pour la 3D."""
    settings = get_settings()
    engine = engine or engine_for(settings.database_url)
    redis = redis or Redis.from_url(settings.redis_url)
    lidar = lidar or make_lidar_source(GeodataSettings())
    cfg = cfg or load_config()
    rid = uuid.UUID(run_id)
    channel = channel_for(rid)
    sessions = session_factory(engine)

    def publish(ev: dict[str, Any]) -> None:
        redis.publish(channel, json.dumps(ev))

    with sessions() as s:
        run = s.get(Run, rid)
        if run is None:
            raise ValueError(f"Run inconnu : {run_id}")
        geom = to_shape(run.geometry)
        group, source = run.species_group, run.source
        run.status, run.stage, run.pct = RunStatus.RUNNING, "emprise", 0.0
        run.terrain, run.terrain_meta = None, None
        # Relance éventuelle d'un run interrompu : on repart de zéro.
        s.execute(delete(Tree).where(Tree.run_id == rid))
        s.commit()

    last = {"stage": None, "pct": -100.0, "t": 0.0}

    def emit(ev: dict[str, Any]) -> None:
        if ev["type"] == "terrain":
            _save_terrain(sessions, rid, ev["terrain"])
            publish({"type": "terrain"})  # simple signal : le client lit GET /terrain
            return
        if ev["type"] == "trees":
            b = ev["batch"]
            copy_trees(
                engine, zip([rid] * len(b["id"]), *(b[c] for c in TREE_COLUMNS), strict=True)
            )
        elif ev["type"] == "progress":
            now = time.monotonic()
            if (
                ev["stage"] != last["stage"]
                or ev["pct"] - last["pct"] >= 5
                or now - last["t"] > PROGRESS_MIN_INTERVAL_S
            ):
                with sessions() as s:
                    r = s.get(Run, rid)
                    r.stage, r.pct = ev["stage"], ev["pct"]
                    s.commit()
                last.update(stage=ev["stage"], pct=ev["pct"], t=now)
        publish(ev)

    try:
        result = run_pipeline(geom, lidar, cfg, emit=emit, source=source, species_group=group)
    except PipelineError as exc:
        _fail(sessions, rid, exc.code, exc.message)
        publish({"type": "error", "code": exc.code, "message": exc.message})
        return {"status": "error", "code": exc.code}
    except Exception:
        log.exception("Échec du run %s", run_id)
        msg = "Erreur interne pendant le traitement de la parcelle."
        _fail(sessions, rid, "internal", msg)
        publish({"type": "error", "code": "internal", "message": msg})
        raise

    with sessions() as s:
        r = s.get(Run, rid)
        r.summary = result.summary
        r.status, r.stage, r.pct = RunStatus.DONE, "termine", 100.0
        r.finished_at = datetime.now(UTC)
        s.commit()
    publish({"type": "done", "summary": result.summary})
    return {"status": "done", "trees": len(result.trees)}


def _save_terrain(sessions, rid: uuid.UUID, t: Terrain) -> None:
    with sessions() as s:
        r = s.get(Run, rid)
        r.terrain = np.ascontiguousarray(t.z, dtype="<f4").tobytes()
        r.terrain_meta = {
            "xmin": t.xmin,
            "ymax": t.ymax,
            "step": t.step,
            "width": int(t.z.shape[1]),
            "height": int(t.z.shape[0]),
        }
        s.commit()


def _fail(sessions, rid: uuid.UUID, code: str, message: str) -> None:
    with sessions() as s:
        r = s.get(Run, rid)
        r.status, r.error_code, r.error_message = RunStatus.ERROR, code, message
        r.finished_at = datetime.now(UTC)
        s.commit()
