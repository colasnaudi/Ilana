"""LiDAR HD IGN : index des dalles, téléchargement des nuages LAZ (COPC) et rasters dérivés.

Index : couche WFS Géoplateforme « IGNF_LIDAR-HD_METADONNEE:metadata », une entité par dalle
de 1 km x 1 km avec l'URL du nuage classé (url_npl) et des MNT/MNS/MNH à 0,5 m (WMS-R).
Voir docs/data-sources.md.
"""

import hashlib
import json
import math
import os
from collections.abc import Callable
from pathlib import Path
from typing import Literal, Protocol

import httpx
from pydantic import BaseModel
from shapely.geometry import box
from shapely.geometry.base import BaseGeometry

from sylva_geodata.http import SourceError, get_json, make_client
from sylva_geodata.settings import GeodataSettings

RasterKind = Literal["mnt", "mns", "mnh"]
TILE_SIZE_M = 1000
RASTER_RES_M = 0.5
# Les rasters LiDAR HD ont leurs centres de pixels sur des multiples de 0,5 m :
# les bords de pixels sont donc décalés de 0,25 m (cf. BBOX=375999.75,... dans les métadonnées).
RASTER_GRID_OFFSET_M = 0.25
MAX_RASTER_BLOCK_M = 1000  # 2000 px à 0,5 m par requête WMS-R
WMSR_LAYERS: dict[RasterKind, str] = {
    "mnt": "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
    "mns": "IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
    "mnh": "IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
}
WFS_INDEX_LAYER = "IGNF_LIDAR-HD_METADONNEE:metadata"

Bounds = tuple[float, float, float, float]  # xmin, ymin, xmax, ymax en Lambert-93


class LidarTile(BaseModel):
    name: str  # ex. LHD_FXX_0376_6353
    x_min: float
    y_max: float
    laz_url: str
    acquisition_date: str | None = None
    point_count: int | None = None

    @property
    def bounds(self) -> Bounds:
        return (self.x_min, self.y_max - TILE_SIZE_M, self.x_min + TILE_SIZE_M, self.y_max)

    @property
    def filename(self) -> str:
        return self.laz_url.rsplit("/", 1)[-1]


def tile_from_properties(props: dict) -> LidarTile:
    """Construit une dalle depuis les attributs WFS. 'coordonnees_nw' = 'XXXX-YYYY' en km."""
    x_km, y_km = (int(v) for v in props["coordonnees_nw"].split("-"))
    return LidarTile(
        name=f"LHD_FXX_{x_km:04d}_{y_km:04d}",
        x_min=x_km * 1000.0,
        y_max=y_km * 1000.0,
        laz_url=props["url_npl"],
        acquisition_date=(props.get("date_debut_acquisition") or "").rstrip("Z") or None,
        point_count=props.get("nombre_points"),
    )


def snap_bounds(bounds: Bounds) -> Bounds:
    """Étend une emprise pour qu'elle tombe exactement sur la grille des rasters IGN."""
    r, o = RASTER_RES_M, RASTER_GRID_OFFSET_M
    xmin, ymin, xmax, ymax = bounds
    return (
        math.floor((xmin + o) / r) * r - o,
        math.floor((ymin + o) / r) * r - o,
        math.ceil((xmax + o) / r) * r - o,
        math.ceil((ymax + o) / r) * r - o,
    )


def split_bounds(bounds: Bounds, block: float = MAX_RASTER_BLOCK_M) -> list[Bounds]:
    xmin, ymin, xmax, ymax = bounds
    out = []
    y = ymin
    while y < ymax - 1e-6:
        x = xmin
        y2 = min(y + block, ymax)
        while x < xmax - 1e-6:
            x2 = min(x + block, xmax)
            out.append((x, y, x2, y2))
            x = x2
        y = y2
    return out


class LidarSource(Protocol):
    def tiles_for(self, geom_l93: BaseGeometry) -> list[LidarTile]: ...
    def laz_path(
        self, tile: LidarTile, progress: Callable[[float], None] | None = None
    ) -> Path: ...
    def raster_paths(self, kind: RasterKind, bounds: Bounds) -> list[Path]: ...


class GeoplateformeLidar:
    def __init__(self, settings: GeodataSettings, transport: httpx.BaseTransport | None = None):
        self._s = settings
        self._client = make_client(settings.http_timeout_s, transport)
        self._dl_client = make_client(settings.download_timeout_s, transport)
        self._cache = Path(settings.cache_dir)

    # --- index ---
    def tiles_for(self, geom_l93: BaseGeometry) -> list[LidarTile]:
        xmin, ymin, xmax, ymax = geom_l93.bounds
        params = {
            "SERVICE": "WFS",
            "VERSION": "2.0.0",
            "REQUEST": "GetFeature",
            "TYPENAMES": WFS_INDEX_LAYER,
            "OUTPUTFORMAT": "application/json",
            "SRSNAME": "EPSG:2154",
            "BBOX": f"{xmin},{ymin},{xmax},{ymax},urn:ogc:def:crs:EPSG::2154",
            "PROPERTYNAME": "coordonnees_nw,url_npl,date_debut_acquisition,nombre_points",
            "COUNT": "200",
        }
        try:
            feats = get_json(self._client, self._s.geopf_wfs_url, params)["features"]
            tiles = {t.name: t for t in (tile_from_properties(f["properties"]) for f in feats)}
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise SourceError(f"Index LiDAR HD (WFS) : {exc}") from exc
        # Le filtre BBOX du WFS est grossier : on ne garde que les dalles qui touchent la géométrie.
        return sorted(
            (t for t in tiles.values() if box(*t.bounds).intersects(geom_l93)),
            key=lambda t: t.name,
        )

    # --- nuages ---
    def laz_path(self, tile: LidarTile, progress: Callable[[float], None] | None = None) -> Path:
        """Chemin local de la dalle, téléchargée si besoin. `progress(fraction)` est appelé
        pendant le téléchargement (une dalle fait ~100 Mo : plusieurs dizaines de secondes)."""
        dest = self._cache / "lidar" / tile.filename
        if dest.exists():
            return dest
        dest.parent.mkdir(parents=True, exist_ok=True)
        # Fichier temporaire propre au processus : deux workers peuvent viser la même dalle.
        part = dest.with_name(f"{dest.name}.{os.getpid()}.part")
        try:
            with self._dl_client.stream("GET", tile.laz_url) as r:
                r.raise_for_status()
                expected = int(r.headers.get("content-length", 0))
                done = 0
                with part.open("wb") as fh:
                    for chunk in r.iter_bytes(1 << 20):
                        fh.write(chunk)
                        done += len(chunk)
                        if progress and expected:
                            progress(min(done / expected, 1.0))
            if expected and part.stat().st_size != expected:
                raise SourceError(f"Téléchargement incomplet de {tile.filename}")
            part.replace(dest)  # écriture atomique : jamais de fichier partiel dans le cache
        except httpx.HTTPError as exc:
            raise SourceError(f"Téléchargement LiDAR HD {tile.filename} : {exc}") from exc
        finally:
            part.unlink(missing_ok=True)
        return dest

    # --- rasters dérivés (MNT/MNS/MNH à 0,5 m) ---
    def raster_paths(self, kind: RasterKind, bounds: Bounds) -> list[Path]:
        paths = []
        for b in split_bounds(snap_bounds(bounds)):
            key = hashlib.sha1(json.dumps([kind, b]).encode()).hexdigest()[:16]
            dest = self._cache / "rasters" / f"{kind}_{key}.tif"
            if not dest.exists():
                self._fetch_raster(kind, b, dest)
            paths.append(dest)
        return paths

    def _fetch_raster(self, kind: RasterKind, b: Bounds, dest: Path) -> None:
        width = round((b[2] - b[0]) / RASTER_RES_M)
        height = round((b[3] - b[1]) / RASTER_RES_M)
        params = {
            "SERVICE": "WMS",
            "VERSION": "1.3.0",
            "REQUEST": "GetMap",
            "LAYERS": WMSR_LAYERS[kind],
            "STYLES": "",
            "FORMAT": "image/geotiff",
            "CRS": "EPSG:2154",
            "BBOX": ",".join(f"{v:.2f}" for v in b),
            "WIDTH": str(width),
            "HEIGHT": str(height),
            "EXCEPTIONS": "text/xml",
        }
        try:
            r = self._client.get(self._s.geopf_wmsr_url, params=params)
            r.raise_for_status()
        except httpx.HTTPError as exc:
            raise SourceError(f"Raster LiDAR HD {kind} (WMS-R) : {exc}") from exc
        if "tiff" not in r.headers.get("content-type", ""):
            raise SourceError(f"Raster LiDAR HD {kind} : réponse inattendue {r.text[:300]}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        part = dest.with_suffix(".part")
        part.write_bytes(r.content)
        part.replace(dest)


class OfflineLidar:
    """Sert les nuages et rasters découpés de data/samples/<idu>/ (mode hors ligne)."""

    def __init__(self, samples_dir: Path):
        self._samples = []
        for meta in sorted(Path(samples_dir).glob("*/sample.json")):
            info = json.loads(meta.read_text())
            src = (info.get("lidar_tiles") or [{}])[0]
            self._samples.append((meta.parent, box(*info["bounds_l93"]), src))

    def tiles_for(self, geom_l93: BaseGeometry) -> list[LidarTile]:
        for folder, extent, src in self._samples:
            if extent.covers(geom_l93):
                xmin, _, _, ymax = extent.bounds
                return [
                    LidarTile(
                        name=f"sample-{folder.name}",
                        x_min=xmin,
                        y_max=ymax,
                        laz_url=(folder / "cloud.laz").resolve().as_uri(),
                        acquisition_date=src.get("acquisition_date"),
                    )
                ]
        return []

    def laz_path(self, tile: LidarTile, progress: Callable[[float], None] | None = None) -> Path:
        if not tile.laz_url.startswith("file://"):
            raise SourceError("Mode hors ligne : seul le jeu d'exemple est disponible")
        return Path(tile.laz_url.removeprefix("file://"))

    def raster_paths(self, kind: RasterKind, bounds: Bounds) -> list[Path]:
        for folder, extent, _ in self._samples:
            if extent.covers(box(*bounds)):
                return [folder / f"{kind}.tif"]
        raise SourceError("Mode hors ligne : emprise hors du jeu d'exemple")


def make_lidar_source(settings: GeodataSettings) -> LidarSource:
    if settings.offline:
        return OfflineLidar(settings.samples_dir)
    return GeoplateformeLidar(settings)
