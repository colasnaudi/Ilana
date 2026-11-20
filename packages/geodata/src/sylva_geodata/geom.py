"""Conversions de coordonnées. Lambert-93 (EPSG:2154) est le système de travail ;
WGS84 (EPSG:4326, ordre lon/lat) ne sert qu'à l'échange avec la carte et certaines API."""

from functools import lru_cache

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry.base import BaseGeometry

L93 = 2154
WGS84 = 4326


@lru_cache
def _transformer(src: int, dst: int) -> Transformer:
    return Transformer.from_crs(src, dst, always_xy=True)


def reproject(geom: BaseGeometry, src: int, dst: int) -> BaseGeometry:
    t = _transformer(src, dst)

    def fn(coords: np.ndarray) -> np.ndarray:
        x, y = t.transform(coords[:, 0], coords[:, 1])
        return np.column_stack([x, y])

    return shapely.transform(geom, fn)


def to_l93(geom: BaseGeometry) -> BaseGeometry:
    return reproject(geom, WGS84, L93)


def to_wgs84(geom: BaseGeometry) -> BaseGeometry:
    return reproject(geom, L93, WGS84)
