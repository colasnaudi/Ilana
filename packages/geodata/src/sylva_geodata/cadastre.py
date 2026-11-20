"""Cadastre : recherche de parcelle par référence ou par point.

Source réseau : API Carto IGN, module cadastre (données Parcellaire Express).
Voir docs/data-sources.md.
"""

import json
import logging
from pathlib import Path
from typing import Any, Protocol

import httpx
from pydantic import BaseModel
from shapely.geometry import Point, shape

from sylva_geodata.http import SourceError, make_client
from sylva_geodata.settings import GeodataSettings

log = logging.getLogger(__name__)
WFS_PARCEL_LAYER = "CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle"


class Parcel(BaseModel):
    idu: str  # identifiant unique 14 caractères : INSEE(5) + préfixe(3) + section(2) + numéro(4)
    code_insee: str
    section: str
    numero: str
    commune: str | None = None
    contenance_m2: float | None = None  # surface cadastrale déclarée
    geometry: dict[str, Any]  # GeoJSON, WGS84 (lon, lat)


def normalize_section(section: str) -> str:
    """Les sections sont stockées sur 2 caractères complétés par des zéros : 'B' -> '0B'."""
    s = section.strip().upper()
    if not s or len(s) > 2:
        raise ValueError(f"Section cadastrale invalide : {section!r}")
    return s.rjust(2, "0")


def normalize_numero(numero: str | int) -> str:
    n = str(numero).strip()
    if not n.isdigit() or len(n) > 4:
        raise ValueError(f"Numéro de parcelle invalide : {numero!r}")
    return n.rjust(4, "0")


def normalize_insee(insee: str) -> str:
    s = insee.strip().upper()
    if len(s) != 5:
        raise ValueError(f"Code INSEE invalide : {insee!r}")
    return s


def _feature_to_parcel(f: dict[str, Any]) -> Parcel:
    p = f["properties"]
    return Parcel(
        idu=p["idu"],
        code_insee=p["code_insee"],
        section=p["section"],
        numero=p["numero"],
        commune=p.get("nom_com"),
        contenance_m2=p.get("contenance"),
        geometry=f["geometry"],
    )


class CadastreClient(Protocol):
    def search(self, insee: str, section: str, numero: str) -> Parcel | None: ...
    def at(self, lon: float, lat: float) -> Parcel | None: ...


class ApiCartoCadastre:
    def __init__(self, settings: GeodataSettings, transport: httpx.BaseTransport | None = None):
        self._base = settings.apicarto_url.rstrip("/") + "/cadastre/parcelle"
        self._client = make_client(settings.http_timeout_s, transport)

    def _get(self, params: dict[str, str]) -> list[Parcel]:
        try:
            r = self._client.get(self._base, params=params)
            r.raise_for_status()
            return [_feature_to_parcel(f) for f in r.json().get("features", [])]
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise SourceError(f"API Carto cadastre : {exc}") from exc

    def search(self, insee: str, section: str, numero: str) -> Parcel | None:
        found = self._get(
            {
                "code_insee": normalize_insee(insee),
                "section": normalize_section(section),
                "numero": normalize_numero(numero),
            }
        )
        return found[0] if found else None

    def at(self, lon: float, lat: float) -> Parcel | None:
        geom = json.dumps({"type": "Point", "coordinates": [lon, lat]})
        found = self._get({"geom": geom})
        return found[0] if found else None


class GeoplateformeWfsCadastre:
    """Même donnée (Parcellaire Express) via le WFS Géoplateforme : attributs identiques à
    API Carto. Sert de secours quand API Carto est indisponible."""

    def __init__(self, settings: GeodataSettings, transport: httpx.BaseTransport | None = None):
        self._url = settings.geopf_wfs_url
        self._client = make_client(settings.http_timeout_s, transport)

    def _get(self, extra: dict[str, str]) -> list[dict]:
        params = {
            "SERVICE": "WFS",
            "VERSION": "2.0.0",
            "REQUEST": "GetFeature",
            "TYPENAMES": WFS_PARCEL_LAYER,
            "OUTPUTFORMAT": "application/json",
            "COUNT": "20",
            **extra,
        }
        try:
            r = self._client.get(self._url, params=params)
            r.raise_for_status()
            return r.json().get("features", [])
        except (httpx.HTTPError, ValueError) as exc:
            raise SourceError(f"WFS cadastre : {exc}") from exc

    def search(self, insee: str, section: str, numero: str) -> Parcel | None:
        cql = (
            f"code_insee='{normalize_insee(insee)}' AND section='{normalize_section(section)}' "
            f"AND numero='{normalize_numero(numero)}'"
        )
        feats = self._get({"CQL_FILTER": cql})
        return _feature_to_parcel(feats[0]) if feats else None

    def at(self, lon: float, lat: float) -> Parcel | None:
        d = 1e-6  # BBOX minuscule autour du point (axes lat, lon en EPSG:4326 / WFS 2.0)
        bbox = f"{lat - d},{lon - d},{lat + d},{lon + d},urn:ogc:def:crs:EPSG::4326"
        pt = Point(lon, lat)
        for f in self._get({"BBOX": bbox}):
            if f.get("geometry") and shape(f["geometry"]).covers(pt):
                return _feature_to_parcel(f)
        return None


class FallbackCadastre:
    """Interroge la source principale, puis la source de secours en cas d'indisponibilité.
    Chaque bascule est journalisée (pas de contournement silencieux)."""

    def __init__(self, primary: CadastreClient, secondary: CadastreClient):
        self._primary = primary
        self._secondary = secondary

    def _call(self, name: str, *args):
        try:
            return getattr(self._primary, name)(*args)
        except SourceError as exc:
            log.warning("Cadastre principal indisponible (%s) : bascule sur le WFS", exc)
            try:
                return getattr(self._secondary, name)(*args)
            except SourceError as exc2:
                raise SourceError(f"{exc} ; secours : {exc2}") from exc2

    def search(self, insee: str, section: str, numero: str) -> Parcel | None:
        return self._call("search", insee, section, numero)

    def at(self, lon: float, lat: float) -> Parcel | None:
        return self._call("at", lon, lat)


class OfflineCadastre:
    """Cherche dans les parcelles des jeux d'exemple (data/samples/*/parcel.geojson)."""

    def __init__(self, samples_dir: Path):
        self._parcels = [
            _feature_to_parcel(json.loads(p.read_text()))
            for p in sorted(samples_dir.glob("*/parcel.geojson"))
        ]

    def search(self, insee: str, section: str, numero: str) -> Parcel | None:
        key = (normalize_insee(insee), normalize_section(section), normalize_numero(numero))
        return next((p for p in self._parcels if (p.code_insee, p.section, p.numero) == key), None)

    def at(self, lon: float, lat: float) -> Parcel | None:
        pt = Point(lon, lat)
        return next((p for p in self._parcels if shape(p.geometry).covers(pt)), None)


def make_cadastre_client(settings: GeodataSettings) -> CadastreClient:
    if settings.offline:
        return OfflineCadastre(settings.samples_dir)
    return FallbackCadastre(ApiCartoCadastre(settings), GeoplateformeWfsCadastre(settings))
