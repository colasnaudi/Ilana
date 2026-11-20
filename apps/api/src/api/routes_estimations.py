import asyncio
import base64
import contextlib
import json
import struct
import uuid
from typing import Annotated, Literal

import numpy as np
from fastapi import APIRouter, Depends, Query, Response, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from redis import asyncio as aioredis
from rq import Queue
from sqlalchemy import Engine
from sqlalchemy.orm import Session
from sylva_core.estimation.schemas import SpeciesConfig
from sylva_db.events import channel_for
from sylva_db.models import Estimation, RunStatus
from sylva_db.session import session_factory
from sylva_geodata.cadastre import CadastreClient

from api.deps import (
    get_async_redis,
    get_cadastre,
    get_engine,
    get_queue,
    get_session,
    get_species_config,
)
from api.errors import api_error
from api.schemas import EstimationCreate, EstimationOut, TerrainOut, TreesColumns
from api.service import create_estimation, load_trees, to_out, trees_to_columns
from api.settings import Settings, get_settings

router = APIRouter(tags=["estimations"])

SessionDep = Annotated[Session, Depends(get_session)]
SpeciesDep = Annotated[SpeciesConfig, Depends(get_species_config)]

TREES_MAGIC = b"SYLT"
TREES_VERSION = 1
TREES_HEADER = struct.Struct("<4sIIIdd")  # magic, version, count, réservé, origine x, origine y


def _get(s: Session, estimation_id: uuid.UUID) -> Estimation:
    est = s.get(Estimation, estimation_id)
    if est is None:
        raise api_error(404, "estimation_not_found", "Estimation introuvable.")
    return est


@router.post("/estimations", response_model=EstimationOut, status_code=201)
def post_estimation(
    body: EstimationCreate,
    s: SessionDep,
    species: SpeciesDep,
    queue: Annotated[Queue, Depends(get_queue)],
    cadastre: Annotated[CadastreClient, Depends(get_cadastre)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> EstimationOut:
    est = create_estimation(s, queue, body, cadastre, species, settings)
    return to_out(s, est, species)


@router.get("/estimations/{estimation_id}", response_model=EstimationOut)
def get_estimation(estimation_id: uuid.UUID, s: SessionDep, species: SpeciesDep) -> EstimationOut:
    return to_out(s, _get(s, estimation_id), species)


@router.get(
    "/estimations/{estimation_id}/trees",
    response_model=TreesColumns,
    responses={
        200: {
            "content": {"application/octet-stream": {}},
            "description": "JSON colonnes, ou binaire (format=bin) décrit dans docs/api.md",
        }
    },
)
def get_trees(
    estimation_id: uuid.UUID,
    s: SessionDep,
    format: Annotated[Literal["json", "bin"], Query()] = "json",
):
    est = _get(s, estimation_id)
    t = load_trees(s, est.run_id)
    if format == "json":
        return trees_to_columns(t)
    bounds = (est.run.summary or {}).get("grid", {}).get("bounds")
    ox, oy = (bounds[0], bounds[1]) if bounds else (0.0, 0.0)
    n = len(t["id"])
    parts = [
        TREES_HEADER.pack(TREES_MAGIC, TREES_VERSION, n, 0, float(ox), float(oy)),
        t["id"].astype("<u4").tobytes(),
        (t["x"] - ox).astype("<f4").tobytes(),
        (t["y"] - oy).astype("<f4").tobytes(),
        t["z_ground"].astype("<f4").tobytes(),
        t["height"].astype("<f4").tobytes(),
        t["crown_diameter_m"].astype("<f4").tobytes(),
        t["crown_area_m2"].astype("<f4").tobytes(),
        t["regen"].astype("<u1").tobytes(),
    ]
    return Response(b"".join(parts), media_type="application/octet-stream")


@router.get("/estimations/{estimation_id}/terrain", response_model=TerrainOut)
def get_terrain(estimation_id: uuid.UUID, s: SessionDep) -> TerrainOut:
    run = _get(s, estimation_id).run
    if run.terrain is None or run.terrain_meta is None:
        raise api_error(409, "not_ready", "Le terrain n'est pas encore calculé.")
    z = np.frombuffer(run.terrain, dtype="<f4")
    return TerrainOut(
        **run.terrain_meta,
        z_min=float(z.min()),
        z_max=float(z.max()),
        z=base64.b64encode(run.terrain).decode(),
    )


@router.websocket("/ws/estimations/{estimation_id}")
async def ws_estimation(
    ws: WebSocket,
    estimation_id: uuid.UUID,
    redis: Annotated[aioredis.Redis, Depends(get_async_redis)],
    species: SpeciesDep,
    settings: Annotated[Settings, Depends(get_settings)],
    engine: Annotated[Engine, Depends(get_engine)],
) -> None:
    """Progression et arbres d'une estimation.

    Messages : progress, terrain (le MNT est disponible via GET /terrain), trees, done, error.
    Ordre garanti : abonnement Redis, puis rejeu des arbres déjà en base, puis relais des
    événements en direct (les arbres déjà envoyés sont filtrés par identifiant). Le worker
    écrit chaque lot en base avant de le publier : aucun arbre n'est perdu ni doublé.
    """
    await ws.accept()
    sessions = session_factory(engine)

    def snapshot(after_id: int):
        with sessions() as s:
            est = s.get(Estimation, estimation_id)
            if est is None:
                return None
            run = est.run
            terrain_ready = run.terrain is not None
            trees = load_trees(s, run.id, after_id)
            return est.run_id, run.status, run.stage, run.pct, terrain_ready, trees

    def final_summary():
        with sessions() as s:
            est = s.get(Estimation, estimation_id)
            return to_out(s, est, species).model_dump(mode="json")

    pubsub = redis.pubsub()
    try:
        first = await run_in_threadpool(snapshot, -1)
        if first is None:
            await ws.send_json(
                {
                    "type": "error",
                    "code": "estimation_not_found",
                    "message": "Estimation introuvable.",
                }
            )
            return
        run_id = first[0]
        await pubsub.subscribe(channel_for(run_id))
        # Relecture après abonnement : rien ne peut tomber entre les deux.
        _, status, stage, pct, terrain_sent, trees = await run_in_threadpool(snapshot, -1)
        await ws.send_json({"type": "progress", "stage": stage, "pct": pct})
        if terrain_sent:
            await ws.send_json({"type": "terrain"})
        last_id = -1
        n = len(trees["id"])
        for i in range(0, n, settings.trees_ws_batch):
            chunk = {k: v[i : i + settings.trees_ws_batch] for k, v in trees.items()}
            batch = trees_to_columns(chunk)
            batch.pop("count")
            await ws.send_json({"type": "trees", "batch": batch})
        if n:
            last_id = int(trees["id"][-1])
        if status == RunStatus.DONE:
            await ws.send_json({"type": "done", "summary": await run_in_threadpool(final_summary)})
            return
        if status == RunStatus.ERROR:
            out = await run_in_threadpool(final_summary)
            await ws.send_json({"type": "error", **(out["error"] or {})})
            return

        while True:
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if msg is None:
                await asyncio.sleep(0)
                continue
            ev = json.loads(msg["data"])
            if ev["type"] == "trees":
                ids = ev["batch"]["id"]
                keep = [i for i, tid in enumerate(ids) if tid > last_id]
                if not keep:
                    continue
                if len(keep) < len(ids):
                    ev["batch"] = {k: [v[i] for i in keep] for k, v in ev["batch"].items()}
                last_id = ev["batch"]["id"][-1]
                await ws.send_json(ev)
            elif ev["type"] == "progress":
                await ws.send_json(ev)
            elif ev["type"] == "terrain" and not terrain_sent:
                terrain_sent = True
                await ws.send_json(ev)
            elif ev["type"] == "done":
                await ws.send_json(
                    {"type": "done", "summary": await run_in_threadpool(final_summary)}
                )
                return
            elif ev["type"] == "error":
                await ws.send_json(
                    {"type": "error", "code": ev.get("code"), "message": ev["message"]}
                )
                return
    except WebSocketDisconnect:
        return
    finally:
        await pubsub.aclose()
        with contextlib.suppress(RuntimeError):
            await ws.close()
