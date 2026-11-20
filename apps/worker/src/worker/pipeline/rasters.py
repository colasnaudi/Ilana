"""Construction du MNT, du MNS et du MNH à partir du nuage de points (chemin de référence)."""

from collections.abc import Iterable
from pathlib import Path

import laspy
import numpy as np
from laspy.copc import Bounds
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator

from worker.pipeline.config import ChmCfg, RastersCfg
from worker.pipeline.grid import Grid

CHUNK = 2_000_000
COPC_BLOCK_M = 500.0


class Accumulator:
    """Accumule les points par cellule sans garder le nuage en mémoire."""

    def __init__(self, grid: Grid, cfg: RastersCfg):
        self.grid = grid
        self.cfg = cfg
        n = grid.width * grid.height
        self.ground_sum = np.zeros(n)
        self.ground_cnt = np.zeros(n, dtype=np.int64)
        self.dsm = np.full(n, -np.inf)
        self.points = 0

    def add(self, x: np.ndarray, y: np.ndarray, z: np.ndarray, cls: np.ndarray) -> None:
        row, col, ok = self.grid.rowcol(x, y)
        if not ok.any():
            return
        idx = row[ok] * self.grid.width + col[ok]
        z, cls = z[ok], cls[ok]
        self.points += int(ok.sum())
        n = self.ground_sum.size
        g = np.isin(cls, self.cfg.ground_classes)
        self.ground_sum += np.bincount(idx[g], weights=z[g], minlength=n)
        self.ground_cnt += np.bincount(idx[g], minlength=n)
        d = np.isin(cls, self.cfg.dsm_classes)
        np.maximum.at(self.dsm, idx[d], z[d])

    def add_laz(self, paths: Iterable[Path]) -> None:
        xmin, ymin, xmax, ymax = self.grid.bounds
        for p in paths:
            with laspy.open(p) as reader:
                hb = reader.header
                if hb.maxs[0] < xmin or hb.mins[0] > xmax or hb.maxs[1] < ymin or hb.mins[1] > ymax:
                    continue
                is_copc = any(v.user_id == "copc" for v in hb.vlrs)
            if is_copc:
                self._add_copc(p)
                continue
            with laspy.open(p) as reader:
                for pts in reader.chunk_iterator(CHUNK):
                    self._add_record(pts)

    def _add_record(self, pts) -> None:
        self.add(
            np.asarray(pts.x),
            np.asarray(pts.y),
            np.asarray(pts.z),
            np.asarray(pts.classification),
        )

    def _add_copc(self, path: Path) -> None:
        """Lecture COPC limitée à l'emprise (index octree) : seuls les nœuds utiles sont lus,
        ~5 fois plus vite qu'une dalle entière pour une petite parcelle. Requêtes par blocs
        pour borner la mémoire ; chaque point n'est compté que dans un bloc (intervalles
        semi-ouverts), car une requête COPC inclut ses bords."""
        xmin, ymin, xmax, ymax = self.grid.bounds
        with laspy.CopcReader.open(path) as reader:
            for bx0 in np.arange(xmin, xmax, COPC_BLOCK_M):
                bx1 = min(bx0 + COPC_BLOCK_M, xmax)
                for by0 in np.arange(ymin, ymax, COPC_BLOCK_M):
                    by1 = min(by0 + COPC_BLOCK_M, ymax)
                    pts = reader.query(Bounds(mins=np.array([bx0, by0]), maxs=np.array([bx1, by1])))
                    if len(pts) == 0:
                        continue
                    x, y = np.asarray(pts.x), np.asarray(pts.y)
                    keep = (x >= bx0) & (y >= by0)
                    keep &= (x < bx1) | (bx1 >= xmax)
                    keep &= (y < by1) | (by1 >= ymax)
                    self._add_record(pts[keep])


def _nearest_fill(a: np.ndarray, missing: np.ndarray) -> np.ndarray:
    if not missing.any():
        return a
    if missing.all():
        raise ValueError("Aucune donnée pour combler la grille")
    idx = ndimage.distance_transform_edt(missing, return_distances=False, return_indices=True)
    return a[tuple(idx)]


def build_dtm(acc: Accumulator) -> np.ndarray:
    """MNT : moyenne des points sol par cellule, trous interpolés linéairement (TIN),
    plus proche voisin hors de l'enveloppe convexe."""
    g = acc.grid
    cnt = acc.ground_cnt.reshape(g.shape)
    dtm = np.full(g.shape, np.nan)
    has = cnt > 0
    if not has.any():
        raise ValueError("Aucun point sol dans l'emprise")
    dtm[has] = (acc.ground_sum.reshape(g.shape)[has]) / cnt[has]
    holes = ~has
    if holes.any():
        # Seuls les bords des zones connues servent de sommets : TIN bien plus léger, même résultat.
        edge = has & ndimage.binary_dilation(holes, structure=np.ones((3, 3)))
        er, ec = np.nonzero(edge)
        if len(er) >= 3:
            interp = LinearNDInterpolator(np.column_stack([er, ec]), dtm[er, ec])
            hr, hc = np.nonzero(holes)
            dtm[hr, hc] = interp(hr, hc)
        dtm = _nearest_fill(dtm, np.isnan(dtm))
    return dtm.astype(np.float32)


def build_dsm(acc: Accumulator, dtm: np.ndarray) -> np.ndarray:
    """MNS : maximum des points sol + végétation. Cellules vides comblées par le maximum
    des voisines (quelques itérations), sinon par le MNT."""
    dsm = acc.dsm.reshape(acc.grid.shape).copy()
    for _ in range(acc.cfg.dsm_fill_iterations):
        empty = ~np.isfinite(dsm)
        if not empty.any():
            break
        neigh = ndimage.maximum_filter(dsm, size=3, mode="nearest")
        dsm[empty] = neigh[empty]
    empty = ~np.isfinite(dsm)
    dsm[empty] = dtm[empty]
    return np.maximum(dsm, dtm).astype(np.float32)


def build_chm(
    dsm: np.ndarray, dtm: np.ndarray, rcfg: RastersCfg, ccfg: ChmCfg, res: float
) -> tuple[np.ndarray, np.ndarray]:
    """MNH brut (creux comblés) et MNH lissé pour la détection."""
    chm = np.clip(dsm - dtm, 0, None)
    chm = np.where(chm > rcfg.max_canopy_height_m, 0, chm).astype(np.float32)
    return fill_pits_and_smooth(chm, ccfg, res)


def fill_pits_and_smooth(chm: np.ndarray, ccfg: ChmCfg, res: float):
    med = ndimage.median_filter(chm, size=3, mode="nearest")
    pits = (med - chm) > ccfg.pit_threshold_m
    raw = np.where(pits, med, chm).astype(np.float32)
    sigma = ccfg.smoothing_sigma_m / res
    smooth = ndimage.gaussian_filter(raw, sigma=sigma) if sigma > 0 else raw.copy()
    return raw, smooth.astype(np.float32)
