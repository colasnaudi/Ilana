"""Générateurs de données synthétiques pour les tests du pipeline."""

import numpy as np


def synthetic_chm(
    size_m: float = 100.0,
    spacing_m: float = 6.0,
    jitter_m: float = 1.0,
    h_range: tuple[float, float] = (12.0, 25.0),
    res: float = 0.5,
    seed: int = 0,
):
    """MNH d'arbres gaussiens à positions connues sur une grille perturbée.

    Renvoie (chm, positions (n, 2) en mètres depuis le coin nord-ouest [x, y_vers_le_bas],
    hauteurs)."""
    rng = np.random.default_rng(seed)
    centers = np.arange(spacing_m / 2, size_m, spacing_m)
    xs, ys = np.meshgrid(centers, centers)
    pos = np.column_stack([xs.ravel(), ys.ravel()]) + rng.uniform(-jitter_m, jitter_m, (xs.size, 2))
    heights = rng.uniform(*h_range, len(pos))
    n = round(size_m / res)
    gx = (np.arange(n) + 0.5) * res
    chm = np.zeros((n, n), np.float32)
    for (x, y), h in zip(pos, heights, strict=True):
        crown_r = 1.2 + 0.08 * h  # rayon de houppier ~2,2-3,2 m
        sigma = crown_r / 2
        d2 = (gx[None, :] - x) ** 2 + (gx[:, None] - y) ** 2
        chm = np.maximum(chm, h * np.exp(-d2 / (2 * sigma**2)))
    return chm, pos, heights


def match(found: np.ndarray, truth: np.ndarray, tol: float) -> int:
    """Nombre d'arbres vrais appariés (un pour un, glouton par distance) à moins de tol m."""
    from scipy.spatial import cKDTree

    if len(found) == 0:
        return 0
    d, j = cKDTree(found).query(truth, k=1, distance_upper_bound=tol)
    used: set[int] = set()
    n = 0
    for i in np.argsort(d):
        if np.isfinite(d[i]) and j[i] not in used:
            used.add(int(j[i]))
            n += 1
    return n
