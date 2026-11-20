import base64
import json
import struct
import threading

import numpy as np
import pytest
from rq import Queue
from worker.jobs import process_run

SAMPLE_REF = {"insee": "40094", "section": "B", "numero": "141"}


def _parcel_geometry(client):
    return client.get("/parcels/search", params=SAMPLE_REF).json()["geometry"]


def _post(client, **body):
    body.setdefault("params", {"species": "pin_maritime"})
    return client.post("/estimations", json=body)


def _run_job(est, db, redis_pair, lidar):
    return process_run(str(est["run_id"]), engine=db, redis=redis_pair[0], lidar=lidar)


def test_parcel_search_and_forest_cover(client):
    r = client.get("/parcels/search", params=SAMPLE_REF)
    assert r.status_code == 200
    p = r.json()
    assert p["idu"] == "400940000B0141"
    assert 2.4 < p["area_ha"] < 2.5
    cov = client.post("/parcels/forest-cover", json={"geometry": p["geometry"]}).json()
    assert cov["suggested_species"] == "pin_maritime"
    assert cov["is_forest"] is True


def test_parcel_not_found_has_code(client):
    r = client.get("/parcels/search", params={"insee": "40094", "section": "B", "numero": "9999"})
    assert r.status_code == 404
    assert r.json()["detail"]["code"] == "parcel_not_found"


def test_full_flow_cache_trees_terrain(client, db, redis_pair, lidar):
    sync, _ = redis_pair
    r = _post(client, parcel=SAMPLE_REF)
    assert r.status_code == 201, r.text
    est = r.json()
    assert est["status"] == "queued" and est["cached"] is False
    assert est["parcel_idu"] == "400940000B0141"
    queue = Queue("sylva", connection=sync)
    assert queue.count == 1 and queue.jobs[0].func_name == "worker.jobs.process_run"

    assert _run_job(est, db, redis_pair, lidar)["status"] == "done"

    done = client.get(f"/estimations/{est['id']}").json()
    assert done["status"] == "done" and done["pct"] == 100
    ind = done["indicators"]
    assert ind["tree_count"] == done["summary"]["tree_count"] > 500
    assert ind["confidence"]["level"] == "elevee"
    assert ind["calibration_status"] == "a_calibrer"
    assert "indicative" in done["disclaimer"]

    # Arbres en colonnes JSON
    cols = client.get(f"/estimations/{est['id']}/trees").json()
    n = cols["count"]
    assert n == len(cols["x"]) == ind["tree_count"] + done["summary"]["regen_count"]
    assert cols["id"] == sorted(cols["id"])

    # Format binaire : mêmes arbres, coordonnées relatives à l'origine
    raw = client.get(f"/estimations/{est['id']}/trees", params={"format": "bin"}).content
    magic, version, count, _, ox, oy = struct.unpack_from("<4sIIIdd", raw, 0)
    assert (magic, version, count) == (b"SYLT", 1, n)
    off = 32
    ids = np.frombuffer(raw, "<u4", n, off)
    off += 4 * n
    xs = np.frombuffer(raw, "<f4", n, off)
    ys = np.frombuffer(raw, "<f4", n, off + 4 * n)
    assert ids.tolist() == cols["id"]
    assert np.allclose(xs + ox, cols["x"], atol=0.02)
    assert np.allclose(ys + oy, cols["y"], atol=0.02)
    assert len(raw) == 32 + n * (4 * 7 + 1)

    # Terrain
    t = client.get(f"/estimations/{est['id']}/terrain").json()
    z = np.frombuffer(base64.b64decode(t["z"]), "<f4")
    assert z.size == t["width"] * t["height"]
    assert t["z_min"] <= z.mean() <= t["z_max"]

    # Même géométrie, autre prix et âge : résultat réutilisé, pas de nouveau job
    r2 = _post(
        client,
        geometry=done["geometry"],
        params={"species": "pin_maritime", "age_years": 30, "price_factor": 1.5},
    )
    est2 = r2.json()
    assert est2["cached"] is True and est2["run_id"] == est["run_id"]
    assert est2["status"] == "done"
    assert queue.count == 1
    assert est2["indicators"]["value"]["central"] > ind["value"]["central"]

    # Autre groupe d'essence → fenêtre de détection différente → nouveau run
    r3 = _post(client, geometry=done["geometry"], params={"species": "chene"})
    assert r3.json()["cached"] is False and r3.json()["run_id"] != est["run_id"]


def test_validation_errors(client):
    geom = _parcel_geometry(client)
    r = _post(client, geometry=geom, params={"species": "baobab"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "unknown_species"
    big = {
        "type": "Polygon",
        "coordinates": [[[-1.2, 44.1], [-1.0, 44.1], [-1.0, 44.3], [-1.2, 44.3], [-1.2, 44.1]]],
    }
    r = _post(client, geometry=big)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "parcel_too_large"
    r = client.post("/estimations", json={"params": {"species": "pin_maritime"}})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "invalid_request"


def test_pipeline_error_is_reported(client, db, redis_pair, lidar):
    # Polygone hors de l'échantillon : pas de couverture LiDAR en mode hors ligne.
    geom = {
        "type": "Polygon",
        "coordinates": [[[2.0, 47.0], [2.001, 47.0], [2.001, 47.001], [2.0, 47.001], [2.0, 47.0]]],
    }
    est = _post(client, geometry=geom).json()
    assert _run_job(est, db, redis_pair, lidar)["status"] == "error"
    out = client.get(f"/estimations/{est['id']}").json()
    assert out["status"] == "error"
    assert out["error"]["code"] == "no_lidar_coverage"
    with client.websocket_connect(f"/ws/estimations/{est['id']}") as ws:
        msgs = [ws.receive_json(), ws.receive_json()]
    assert msgs[-1]["type"] == "error" and msgs[-1]["code"] == "no_lidar_coverage"


def _collect(ws):
    msgs = []
    while True:
        m = ws.receive_json()
        msgs.append(m)
        if m["type"] in ("done", "error"):
            return msgs


def test_websocket_after_completion_replays_everything(client, db, redis_pair, lidar):
    est = _post(client, parcel=SAMPLE_REF).json()
    _run_job(est, db, redis_pair, lidar)
    with client.websocket_connect(f"/ws/estimations/{est['id']}") as ws:
        msgs = _collect(ws)
    ids = [i for m in msgs if m["type"] == "trees" for i in m["batch"]["id"]]
    assert [m["type"] for m in msgs[:2]] == ["progress", "terrain"]
    assert msgs[-1]["type"] == "done"
    assert msgs[-1]["summary"]["indicators"]["tree_count"] > 500
    assert (
        len(ids)
        == len(set(ids))
        == msgs[-1]["summary"]["summary"]["tree_count"]
        + msgs[-1]["summary"]["summary"]["regen_count"]
    )


def test_websocket_live_streaming_no_gap_no_duplicate(client, db, redis_pair, lidar):
    est = _post(client, parcel=SAMPLE_REF).json()
    with client.websocket_connect(f"/ws/estimations/{est['id']}") as ws:
        first = ws.receive_json()
        assert first == {"type": "progress", "stage": "file", "pct": 0.0}
        worker = threading.Thread(target=_run_job, args=(est, db, redis_pair, lidar))
        worker.start()
        msgs = _collect(ws)
        worker.join()
    kinds = [m["type"] for m in msgs]
    assert "progress" in kinds and kinds[-1] == "done"
    stages = [m["stage"] for m in msgs if m["type"] == "progress"]
    assert "detection" in stages
    # Le sol est annoncé avant le premier lot d'arbres (la 3D l'affiche d'abord).
    assert kinds.count("terrain") == 1
    assert kinds.index("terrain") < kinds.index("trees")
    ids = [i for m in msgs if m["type"] == "trees" for i in m["batch"]["id"]]
    total = client.get(f"/estimations/{est['id']}/trees").json()["count"]
    assert sorted(ids) == list(range(total)), "chaque arbre exactement une fois"


def test_unknown_estimation(client):
    r = client.get("/estimations/00000000-0000-0000-0000-000000000000")
    assert r.status_code == 404
    with client.websocket_connect("/ws/estimations/00000000-0000-0000-0000-000000000000") as ws:
        assert ws.receive_json()["code"] == "estimation_not_found"


def test_config_endpoints(client):
    sp = client.get("/config/species").json()
    assert "pin_maritime" in sp["species"] and sp["calibration_status"] == "a_calibrer"
    assert client.get("/config/limits").json() == {"max_area_ha": 200.0}


@pytest.mark.parametrize("path", ["/openapi.json"])
def test_openapi_lists_routes(client, path):
    paths = json.loads(client.get(path).text)["paths"]
    for p in ("/parcels/search", "/parcels/at", "/estimations", "/config/species"):
        assert p in paths


def test_source_outage_message_is_plain_language(client):
    from api.deps import get_cadastre
    from sylva_geodata.http import SourceError

    class Down:
        def search(self, *a):
            raise SourceError("Server error '500 Internal Server Error' for url 'https://…'")

        at = search

    client.app.dependency_overrides[get_cadastre] = lambda: Down()
    r = client.get("/parcels/search", params=SAMPLE_REF)
    assert r.status_code == 502
    detail = r.json()["detail"]
    assert detail["code"] == "source_unavailable"
    assert "cadastre de l'IGN ne répond pas" in detail["message"]
    assert "500" not in detail["message"] and "http" not in detail["message"]
