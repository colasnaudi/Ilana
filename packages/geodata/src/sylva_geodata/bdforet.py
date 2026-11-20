"""BD Forêt V2 : type de formation végétale et essence dominante sur une emprise.

Source : WFS Géoplateforme, couche « LANDCOVER.FORESTINVENTORY.V2:formation_vegetale ».
Voir docs/data-sources.md.
"""

import json
from collections import defaultdict
from pathlib import Path
from typing import Any, Protocol

import httpx
from pydantic import BaseModel
from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry
from shapely.validation import make_valid

from sylva_geodata.http import SourceError, make_client
from sylva_geodata.settings import GeodataSettings

WFS_LAYER = "LANDCOVER.FORESTINVENTORY.V2:formation_vegetale"
PAGE_SIZE = 1000


class CoverShare(BaseModel):
    code_tfv: str
    tfv: str
    essence: str
    area_m2: float
    share: float  # part de la surface de la parcelle (0..1)


class ForestCover(BaseModel):
    shares: list[CoverShare]  # triées par surface décroissante
    forest_share: float  # part de la parcelle couverte par une formation forestière (codes F*)
    dominant_essence: str | None  # essence BD Forêt majoritaire, None si non renseignée


def is_forest(code_tfv: str) -> bool:
    return code_tfv.startswith("F")


def aggregate_cover(features: list[dict[str, Any]], geom_l93: BaseGeometry) -> ForestCover:
    """Intersecte les polygones BD Forêt (Lambert-93) avec la parcelle et agrège par type."""
    total = geom_l93.area
    acc: dict[tuple[str, str, str], float] = defaultdict(float)
    for f in features:
        if not f.get("geometry"):
            continue
        inter = make_valid(shape(f["geometry"])).intersection(geom_l93).area
        if inter <= 0:
            continue
        p = f["properties"]
        acc[(p.get("code_tfv") or "", p.get("tfv") or "", p.get("essence") or "NR")] += inter
    shares = sorted(
        (
            CoverShare(code_tfv=c, tfv=t, essence=e, area_m2=a, share=a / total if total else 0)
            for (c, t, e), a in acc.items()
        ),
        key=lambda s: -s.area_m2,
    )
    forest = [s for s in shares if is_forest(s.code_tfv)]
    by_essence: dict[str, float] = defaultdict(float)
    for s in forest:
        if s.essence not in ("NR", ""):
            by_essence[s.essence] += s.area_m2
    return ForestCover(
        shares=shares,
        forest_share=sum(s.share for s in forest),
        dominant_essence=max(by_essence, key=by_essence.__getitem__) if by_essence else None,
    )


class ForestCoverSource(Protocol):
    def features(self, geom_l93: BaseGeometry) -> list[dict[str, Any]]: ...
    def cover(self, geom_l93: BaseGeometry) -> ForestCover: ...


class GeoplateformeBDForet:
    def __init__(self, settings: GeodataSettings, transport: httpx.BaseTransport | None = None):
        self._url = settings.geopf_wfs_url
        self._client = make_client(settings.http_timeout_s, transport)

    def features(self, geom_l93: BaseGeometry) -> list[dict[str, Any]]:
        xmin, ymin, xmax, ymax = geom_l93.bounds
        out: list[dict[str, Any]] = []
        start = 0
        while True:
            params = {
                "SERVICE": "WFS",
                "VERSION": "2.0.0",
                "REQUEST": "GetFeature",
                "TYPENAMES": WFS_LAYER,
                "OUTPUTFORMAT": "application/json",
                "SRSNAME": "EPSG:2154",
                "BBOX": f"{xmin},{ymin},{xmax},{ymax},urn:ogc:def:crs:EPSG::2154",
                "COUNT": str(PAGE_SIZE),
                "STARTINDEX": str(start),
            }
            try:
                r = self._client.get(self._url, params=params)
                r.raise_for_status()
                page = r.json()["features"]
            except (httpx.HTTPError, KeyError, ValueError) as exc:
                raise SourceError(f"BD Forêt V2 (WFS) : {exc}") from exc
            out.extend(page)
            if len(page) < PAGE_SIZE:
                return out
            start += PAGE_SIZE

    def cover(self, geom_l93: BaseGeometry) -> ForestCover:
        return aggregate_cover(self.features(geom_l93), geom_l93)


class OfflineBDForet:
    def __init__(self, samples_dir: Path):
        self._feats: list[dict[str, Any]] = []
        for p in sorted(Path(samples_dir).glob("*/bdforet.geojson")):
            self._feats.extend(json.loads(p.read_text())["features"])

    def features(self, geom_l93: BaseGeometry) -> list[dict[str, Any]]:
        return [f for f in self._feats if shape(f["geometry"]).intersects(geom_l93)]

    def cover(self, geom_l93: BaseGeometry) -> ForestCover:
        return aggregate_cover(self.features(geom_l93), geom_l93)


def make_bdforet_source(settings: GeodataSettings) -> ForestCoverSource:
    if settings.offline:
        return OfflineBDForet(settings.samples_dir)
    return GeoplateformeBDForet(settings)
