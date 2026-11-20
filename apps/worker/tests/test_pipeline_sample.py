"""Bout en bout sur l'échantillon réel (Escource, pin maritime), hors ligne."""

import json
from pathlib import Path

import numpy as np
import pytest
import rasterio
import shapely
from shapely.geometry import box, shape
from sylva_geodata.geom import to_l93
from sylva_geodata.lidar import OfflineLidar
from worker import cli
from worker.pipeline.config import load_config
from worker.pipeline.errors import NoLidarCoverageError, ParcelTooLargeError
from worker.pipeline.run import run_pipeline

SAMPLES = Path(__file__).resolve().parents[3] / "data" / "samples"
SAMPLE = SAMPLES / "400940000B0141"
CFG = load_config()


@pytest.fixture(scope="module")
def parcel():
    return to_l93(shape(json.loads((SAMPLE / "parcel.geojson").read_text())["geometry"]))


@pytest.fixture(scope="module")
def run(parcel):
    events: list[dict] = []
    result = run_pipeline(parcel, OfflineLidar(SAMPLES), CFG, emit=events.append)
    return result, events


def test_tree_count_and_heights_are_plausible(run):
    result, _ = run
    s = result.summary
    # Futaie de pin maritime adulte éclaircie : quelques centaines de tiges/ha, ~16 m.
    assert 250 <= s["stems_per_ha"] <= 900
    assert 12 <= s["height_mean_m"] <= 20
    assert s["height_max_m"] < 30
    assert s["canopy_cover"] > 0.5
    assert s["lidar_acquisition"] == ["2023-08-22"]


def test_trees_are_inside_parcel_with_unique_ids(run, parcel):
    result, _ = run
    c = result.trees.columns
    assert shapely.contains_xy(parcel, c["x"], c["y"]).all()
    assert len(np.unique(c["id"])) == len(c["id"])
    assert (c["crown_area_m2"] > 0).all()
    assert (c["z_ground"] > 30).all() and (c["z_ground"] < 80).all()


def test_dtm_matches_ign_reference(run):
    result, _ = run
    with rasterio.open(SAMPLE / "mnt.tif") as src:
        ign = src.read(1)
    rmse = float(np.sqrt(((result.dtm - ign) ** 2).mean()))
    assert rmse < 0.15, f"RMSE MNT vs IGN = {rmse:.3f} m"


def test_chm_correlates_with_ign_reference(run):
    result, _ = run
    with rasterio.open(SAMPLE / "mnh.tif") as src:
        ign = src.read(1)
    assert np.corrcoef(result.chm.ravel(), ign.ravel())[0, 1] > 0.85


def test_events_progress_then_batches_cover_all_trees(run):
    result, events = run
    stages = [e["stage"] for e in events if e["type"] == "progress"]
    order = ["emprise", "telechargement", "mnt", "mns", "mnh", "detection"]
    assert [s for i, s in enumerate(stages) if i == 0 or stages[i - 1] != s] == order
    batches = [e["batch"] for e in events if e["type"] == "trees"]
    assert sum(len(b["id"]) for b in batches) == len(result.trees)
    assert all(len(b["id"]) <= CFG.processing.batch_size for b in batches)
    json.dumps(batches)  # sérialisable tel quel pour le WebSocket


def test_terrain_downsampled_for_3d(run):
    result, _ = run
    t = result.terrain
    assert t.step == 2.0
    assert t.z.shape == (result.grid.height // 4, result.grid.width // 4)


def test_raster_source_gives_similar_count(run, parcel):
    result, _ = run
    alt = run_pipeline(parcel, OfflineLidar(SAMPLES), CFG, source="raster")
    ratio = alt.summary["tree_count"] / result.summary["tree_count"]
    assert 0.8 < ratio < 1.2


def test_errors_too_large_and_no_coverage(parcel):
    with pytest.raises(ParcelTooLargeError):
        run_pipeline(box(0, 0, 2000, 2000), OfflineLidar(SAMPLES), CFG)
    with pytest.raises(NoLidarCoverageError):
        run_pipeline(box(0, 0, 100, 100), OfflineLidar(SAMPLES), CFG)


def test_cli_process_writes_outputs(tmp_path):
    code = cli.main(
        ["process", "--parcel", "40094:B:141", "--out", str(tmp_path), "--offline", "--quiet"]
    )
    assert code == 0
    for f in ("trees.csv", "dtm.tif", "chm.tif", "terrain.npz", "summary.json"):
        assert (tmp_path / f).exists()
    lines = (tmp_path / "trees.csv").read_text().splitlines()
    assert lines[0].startswith("id,x,y,z_ground,height")
    assert len(lines) - 1 == json.loads((tmp_path / "summary.json").read_text())["tree_count"]
