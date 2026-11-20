"""Détection des cimes et segmentation des houppiers sur le MNH."""

from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from skimage.segmentation import watershed

from worker.pipeline.config import DetectionCfg, SegmentationCfg, WindowCfg


def disk(radius_px: int) -> np.ndarray:
    r = np.arange(-radius_px, radius_px + 1)
    return (r[:, None] ** 2 + r[None, :] ** 2) <= radius_px**2 + 0.5


def detect_treetops(
    chm_smooth: np.ndarray, res: float, window: WindowCfg, min_height: float
) -> tuple[np.ndarray, np.ndarray]:
    """Maxima locaux à fenêtre variable : un pixel est une cime s'il est le maximum dans un
    disque dont le rayon dépend de sa propre hauteur. Renvoie (lignes, colonnes)."""
    cand = chm_smooth >= min_height
    if not cand.any():
        return np.empty(0, int), np.empty(0, int)
    radius_px = np.maximum(1, np.round(window.radius(chm_smooth) / res)).astype(int)
    is_top = np.zeros(chm_smooth.shape, bool)
    for r in np.unique(radius_px[cand]):
        sel = cand & (radius_px == r)
        mf = ndimage.maximum_filter(chm_smooth, footprint=disk(int(r)), mode="nearest")
        is_top |= sel & (chm_smooth >= mf)
    # Plateaux : plusieurs pixels égaux et adjacents → une seule cime (le plus central).
    labels, n = ndimage.label(is_top, structure=np.ones((3, 3)))
    rows = np.empty(n, int)
    cols = np.empty(n, int)
    for i, sl in enumerate(ndimage.find_objects(labels)):
        rr, cc = np.nonzero(labels[sl] == i + 1)
        k = np.argmin((rr - rr.mean()) ** 2 + (cc - cc.mean()) ** 2)
        rows[i] = rr[k] + sl[0].start
        cols[i] = cc[k] + sl[1].start
    return rows, cols


@dataclass
class Crowns:
    labels: np.ndarray  # 0 = hors houppier, i+1 = arbre i
    area_px: np.ndarray
    height: np.ndarray  # hauteur max du MNH brut dans le houppier


def segment_crowns(
    chm_raw: np.ndarray,
    chm_smooth: np.ndarray,
    rows: np.ndarray,
    cols: np.ndarray,
    cfg: SegmentationCfg,
) -> Crowns:
    """Watershed contrôlé par les cimes sur le MNH inversé, masqué par un seuil de hauteur,
    puis exclusion des pixels trop bas par rapport à la cime (bords de houppier, trouées)."""
    n = len(rows)
    markers = np.zeros(chm_smooth.shape, np.int32)
    markers[rows, cols] = np.arange(1, n + 1)
    mask = chm_smooth >= cfg.mask_min_height_m
    mask[rows, cols] = True
    labels = watershed(-chm_smooth, markers, mask=mask)
    top_h = np.concatenate([[0.0], chm_smooth[rows, cols]])
    labels[chm_smooth < cfg.relative_height_min * top_h[labels]] = 0
    labels[rows, cols] = np.arange(1, n + 1)
    idx = np.arange(1, n + 1)
    area = ndimage.sum_labels(np.ones_like(labels), labels, idx).astype(np.int64)
    height = ndimage.maximum(chm_raw, labels, idx).astype(np.float32)
    return Crowns(labels=labels, area_px=area, height=np.asarray(height))


def window_for(cfg: DetectionCfg, group: str | None) -> WindowCfg:
    return cfg.window[group or cfg.default_group]
