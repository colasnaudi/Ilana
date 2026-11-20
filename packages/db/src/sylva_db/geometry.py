"""Normalisation des géométries et clé de cache."""

import hashlib

import shapely
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.base import BaseGeometry


def to_multipolygon(geom: BaseGeometry) -> MultiPolygon:
    geom = shapely.make_valid(geom)
    if isinstance(geom, Polygon):
        return MultiPolygon([geom])
    if isinstance(geom, MultiPolygon):
        return geom
    polys = [g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon)]
    polys += [p for g in getattr(geom, "geoms", []) if isinstance(g, MultiPolygon) for p in g.geoms]
    if not polys:
        raise ValueError("La géométrie ne contient aucun polygone")
    return MultiPolygon(polys)


def geometry_hash(geom_l93: BaseGeometry) -> str:
    """Empreinte stable : coordonnées arrondies au centimètre, géométrie normalisée."""
    g = shapely.set_precision(to_multipolygon(geom_l93), 0.01).normalize()
    return hashlib.sha256(shapely.to_wkb(g, hex=False)).hexdigest()


def cache_key(geom_l93: BaseGeometry, pipeline_version: str, source: str, group: str) -> str:
    h = hashlib.sha256(
        f"{geometry_hash(geom_l93)}|{pipeline_version}|{source}|{group}".encode()
    ).hexdigest()
    return h
