"""Orchestration du pipeline. Chaque étape publie un événement via `emit`."""

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np
import rasterio
import shapely
from rasterio.merge import merge
from shapely.geometry.base import BaseGeometry
from sylva_core import PIPELINE_VERSION
from sylva_geodata.lidar import LidarSource, snap_bounds

from worker.pipeline.config import PipelineConfig
from worker.pipeline.errors import NoGroundPointsError, NoLidarCoverageError, ParcelTooLargeError
from worker.pipeline.grid import Grid
from worker.pipeline.rasters import Accumulator, build_chm, build_dsm, build_dtm
from worker.pipeline.trees import detect_treetops, segment_crowns, window_for

Event = dict[str, Any]
Emit = Callable[[Event], None]
Source = Literal["cloud", "raster"]

TREE_COLUMNS = (
    "id",
    "x",
    "y",
    "z_ground",
    "height",
    "crown_area_m2",
    "crown_diameter_m",
    "regen",
)


@dataclass
class TreeTable:
    """Arbres en colonnes (format compact, direct vers JSON colonnes / binaire)."""

    columns: dict[str, np.ndarray]

    @classmethod
    def empty(cls) -> "TreeTable":
        return cls({c: np.empty(0) for c in TREE_COLUMNS})

    def __len__(self) -> int:
        return len(self.columns["id"])

    @staticmethod
    def concat(tables: list["TreeTable"]) -> "TreeTable":
        if not tables:
            return TreeTable.empty()
        return TreeTable({c: np.concatenate([t.columns[c] for t in tables]) for c in TREE_COLUMNS})

    def slice(self, start: int, stop: int) -> "TreeTable":
        return TreeTable({c: v[start:stop] for c, v in self.columns.items()})

    def to_json_columns(self) -> dict[str, list]:
        out: dict[str, list] = {}
        for c, v in self.columns.items():
            if c in ("id",):
                out[c] = v.astype(int).tolist()
            elif c == "regen":
                out[c] = v.astype(bool).tolist()
            else:
                out[c] = np.round(v.astype(float), 2).tolist()
        return out


@dataclass
class Terrain:
    """MNT sous-échantillonné pour la 3D. z[0, 0] = coin nord-ouest, centres de cellules."""

    xmin: float
    ymax: float
    step: float
    z: np.ndarray


@dataclass
class PipelineResult:
    trees: TreeTable
    terrain: Terrain
    grid: Grid
    dtm: np.ndarray
    chm: np.ndarray
    summary: dict[str, Any] = field(default_factory=dict)


def _noop(_: Event) -> None:
    pass


def _progress(emit: Emit, stage: str, pct: float) -> None:
    emit({"type": "progress", "stage": stage, "pct": round(min(max(pct, 0.0), 100.0), 1)})


def _read_rasters(paths, grid: Grid) -> np.ndarray:
    srcs = [rasterio.open(p) for p in paths]
    try:
        data, _ = merge(srcs, bounds=grid.bounds, res=grid.res, nodata=np.nan)
    finally:
        for s in srcs:
            s.close()
    a = data[0].astype(np.float32)
    a[a <= -9999] = np.nan
    return a


def downsample_terrain(dtm: np.ndarray, grid: Grid, step: float) -> Terrain:
    k = max(1, round(step / grid.res))
    h, w = (dtm.shape[0] // k) * k, (dtm.shape[1] // k) * k
    z = dtm[:h, :w].reshape(h // k, k, w // k, k).mean(axis=(1, 3)).astype(np.float32)
    return Terrain(xmin=grid.xmin, ymax=grid.ymax, step=k * grid.res, z=z)


def run_pipeline(
    parcel_l93: BaseGeometry,
    lidar: LidarSource,
    cfg: PipelineConfig,
    emit: Emit = _noop,
    source: Source = "cloud",
    species_group: str | None = None,
) -> PipelineResult:
    timings: dict[str, float] = {}
    t0 = time.perf_counter()

    def lap(name: str) -> None:
        nonlocal t0
        now = time.perf_counter()
        timings[name] = round(now - t0, 2)
        t0 = now

    # 1. Emprise
    _progress(emit, "emprise", 0)
    area_ha = parcel_l93.area / 1e4
    if area_ha > cfg.footprint.max_area_ha:
        raise ParcelTooLargeError(
            f"La parcelle fait {area_ha:.0f} ha, la limite est {cfg.footprint.max_area_ha:.0f} ha."
        )
    res = cfg.rasters.resolution_m
    buffered = parcel_l93.buffer(cfg.footprint.buffer_m)
    grid = Grid.from_bounds(snap_bounds(buffered.bounds), res)
    tiles = lidar.tiles_for(buffered)
    if not tiles:
        raise NoLidarCoverageError("Pas de couverture LiDAR HD disponible sur cette zone.")
    _progress(emit, "emprise", 100)
    lap("emprise")

    # 2-4. MNT, MNS, MNH
    n_points = None
    if source == "cloud":
        paths = []
        for i, t in enumerate(tiles):
            _progress(emit, "telechargement", 100 * i / len(tiles))
            last = [-1.0]

            def on_bytes(f: float, i: int = i, last: list[float] = last) -> None:
                pct = 100 * (i + f) / len(tiles)
                if pct - last[0] >= 2:  # au plus ~50 événements par dalle
                    last[0] = pct
                    _progress(emit, "telechargement", pct)

            paths.append(lidar.laz_path(t, progress=on_bytes))
        _progress(emit, "telechargement", 100)
        lap("telechargement")
        acc = Accumulator(grid, cfg.rasters)
        for i, p in enumerate(paths):
            _progress(emit, "mnt", 80 * i / len(paths))
            acc.add_laz([p])
        n_points = acc.points
        try:
            dtm = build_dtm(acc)
        except ValueError as exc:
            raise NoGroundPointsError(
                "Aucun point sol dans l'emprise : calcul du MNT impossible."
            ) from exc
        _progress(emit, "mnt", 100)
        lap("mnt")
        dsm = build_dsm(acc, dtm)
        del acc
        _progress(emit, "mns", 100)
        lap("mns")
    else:
        _progress(emit, "telechargement", 0)
        dtm = _read_rasters(lidar.raster_paths("mnt", grid.bounds), grid)
        dsm = _read_rasters(lidar.raster_paths("mns", grid.bounds), grid)
        if np.isnan(dtm).all():
            raise NoLidarCoverageError("Les rasters LiDAR HD sont vides sur cette parcelle.")
        dtm = np.where(np.isnan(dtm), np.nanmean(dtm), dtm).astype(np.float32)
        dsm = np.where(np.isnan(dsm), dtm, dsm).astype(np.float32)
        _progress(emit, "telechargement", 100)
        lap("telechargement")

    # 9. MNT pour la 3D, diffusé dès qu'il existe : le sol s'affiche avant les arbres.
    # (Événement interne : `terrain` porte l'objet Terrain, le worker l'enregistre puis
    # ne publie qu'un signal.)
    terrain = downsample_terrain(
        dtm, grid, cfg.terrain.step_for(grid.width * grid.height * res**2 / 1e4)
    )
    emit({"type": "terrain", "terrain": terrain})
    lap("terrain")

    chm_raw, chm_smooth = build_chm(dsm, dtm, cfg.rasters, cfg.chm, res)
    del dsm
    _progress(emit, "mnh", 100)
    lap("mnh")

    # 5-8. Cimes, houppiers, découpe, diffusion par lots (bloc par bloc)
    trees = _detect_by_blocks(parcel_l93, grid, dtm, chm_raw, chm_smooth, cfg, emit, species_group)
    lap("detection")

    inside = shapely.contains_xy(parcel_l93, *grid.xy(*np.indices(grid.shape).reshape(2, -1)))
    chm_in = chm_raw.reshape(-1)[inside]
    adult = ~trees.columns["regen"].astype(bool)
    h = trees.columns["height"][adult]
    summary = {
        "pipeline_version": PIPELINE_VERSION,
        "source": source,
        "species_group": species_group or cfg.detection.default_group,
        "area_ha": round(area_ha, 4),
        "tree_count": int(adult.sum()),
        "regen_count": int((~adult).sum()),
        "stems_per_ha": round(float(adult.sum()) / area_ha, 1) if area_ha else 0.0,
        "height_mean_m": round(float(h.mean()), 2) if len(h) else None,
        "height_max_m": round(float(h.max()), 2) if len(h) else None,
        "canopy_cover": round(float((chm_in >= cfg.detection.tree_min_height_m).mean()), 3)
        if chm_in.size
        else 0.0,
        "lidar_tiles": [t.name for t in tiles],
        "lidar_acquisition": sorted({t.acquisition_date for t in tiles if t.acquisition_date}),
        "point_count": n_points,
        "point_density_m2": round(n_points / (grid.width * grid.height * res**2), 1)
        if n_points
        else None,
        "grid": {"bounds": list(grid.bounds), "res": res},
        "timings_s": timings,
    }
    return PipelineResult(
        trees=trees, terrain=terrain, grid=grid, dtm=dtm, chm=chm_raw, summary=summary
    )


def _detect_by_blocks(parcel, grid, dtm, chm_raw, chm_smooth, cfg, emit, species_group):
    pc, dc, sc = cfg.processing, cfg.detection, cfg.segmentation
    window = window_for(dc, species_group)
    block, halo = pc.block_px, pc.halo_px
    n_rows, n_cols = grid.shape
    blocks = [(r, c) for r in range(0, n_rows, block) for c in range(0, n_cols, block)]
    tables: list[TreeTable] = []
    next_id = 0

    for bi, (r0, c0) in enumerate(blocks):
        _progress(emit, "detection", 100 * bi / len(blocks))
        wr0, wc0 = max(0, r0 - halo), max(0, c0 - halo)
        wr1, wc1 = min(n_rows, r0 + block + halo), min(n_cols, c0 + block + halo)
        sm = chm_smooth[wr0:wr1, wc0:wc1]
        raw = chm_raw[wr0:wr1, wc0:wc1]
        rows, cols = detect_treetops(sm, grid.res, window, dc.regen_min_height_m)
        if len(rows) == 0:
            continue
        crowns = segment_crowns(raw, sm, rows, cols, sc)
        gr, gc = rows + wr0, cols + wc0
        core = (gr >= r0) & (gr < r0 + block) & (gc >= c0) & (gc < c0 + block)
        x, y = grid.xy(gr, gc)
        keep = core & shapely.contains_xy(parcel, x, y)
        if not keep.any():
            continue
        n = int(keep.sum())
        area = crowns.area_px[keep] * grid.res**2
        height = crowns.height[keep]
        t = TreeTable(
            {
                "id": np.arange(next_id, next_id + n),
                "x": x[keep],
                "y": y[keep],
                "z_ground": dtm[gr[keep], gc[keep]].astype(float),
                "height": height.astype(float),
                "crown_area_m2": area.astype(float),
                "crown_diameter_m": 2 * np.sqrt(area / np.pi),
                "regen": height < dc.tree_min_height_m,
            }
        )
        next_id += n
        tables.append(t)
        # Diffusion dès que le bloc est calculé, en lots de batch_size au plus.
        for s in range(0, n, pc.batch_size):
            emit({"type": "trees", "batch": t.slice(s, s + pc.batch_size).to_json_columns()})
    _progress(emit, "detection", 100)
    return TreeTable.concat(tables)
