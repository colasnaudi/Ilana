"""Lecture et découpe de nuages LAZ (laspy + lazrs), isolées ici pour pouvoir brancher PDAL."""

from collections.abc import Iterable
from pathlib import Path

import laspy
import numpy as np

Bounds = tuple[float, float, float, float]
CHUNK = 2_000_000


def crop_laz(sources: Iterable[Path], bounds: Bounds, dest: Path) -> int:
    """Écrit dans `dest` les points des fichiers `sources` situés dans l'emprise rectangulaire.

    Lecture par blocs pour borner la mémoire (une dalle LiDAR HD fait ~25 millions de points).
    Le premier fichier fournit l'en-tête (format de point, échelles, CRS). Renvoie le nombre de
    points écrits.
    """
    xmin, ymin, xmax, ymax = bounds
    sources = list(sources)
    if not sources:
        raise ValueError("Aucun fichier source")
    with laspy.open(sources[0]) as first:
        header = laspy.LasHeader(
            point_format=first.header.point_format, version=first.header.version
        )
        header.scales = first.header.scales
        header.offsets = first.header.offsets
        crs = first.header.parse_crs()
        if crs is not None:
            header.add_crs(crs)
    written = 0
    dest.parent.mkdir(parents=True, exist_ok=True)
    with laspy.open(dest, mode="w", header=header, do_compress=True) as out:
        for src in sources:
            with laspy.open(src) as reader:
                for pts in reader.chunk_iterator(CHUNK):
                    x, y = np.asarray(pts.x), np.asarray(pts.y)
                    keep = (x >= xmin) & (x <= xmax) & (y >= ymin) & (y <= ymax)
                    if keep.any():
                        sel = pts[keep]
                        # Rééchelonnage vers l'en-tête de sortie (identique pour les dalles IGN).
                        rec = laspy.ScaleAwarePointRecord.zeros(int(keep.sum()), header=header)
                        for dim in sel.point_format.dimension_names:
                            if dim not in ("X", "Y", "Z"):
                                rec[dim] = sel[dim]
                        rec.x, rec.y, rec.z = sel.x, sel.y, sel.z
                        out.write_points(rec)
                        written += int(keep.sum())
    return written
