"""Géocodage (adresse, commune, parcelle) : service de géocodage de la Géoplateforme."""

from typing import Literal

import httpx
from pydantic import BaseModel

from sylva_geodata.http import SourceError, make_client
from sylva_geodata.settings import GeodataSettings

Index = Literal["address", "parcel", "poi"]


class GeocodeResult(BaseModel):
    label: str
    lon: float
    lat: float
    kind: str  # municipality, street, housenumber, parcel…
    citycode: str | None = None


class GeoplateformeGeocoder:
    def __init__(self, settings: GeodataSettings, transport: httpx.BaseTransport | None = None):
        self._url = settings.geocodage_url.rstrip("/") + "/search"
        self._client = make_client(settings.http_timeout_s, transport)

    def search(self, q: str, index: Index = "address", limit: int = 5) -> list[GeocodeResult]:
        try:
            r = self._client.get(self._url, params={"q": q, "index": index, "limit": limit})
            r.raise_for_status()
            feats = r.json()["features"]
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise SourceError(f"Géocodage : {exc}") from exc
        out = []
        for f in feats:
            p = f["properties"]
            lon, lat = f["geometry"]["coordinates"][:2]
            label = p.get("label") or " ".join(
                str(p.get(k, "")) for k in ("city", "section", "number")
            )
            parcel_city = p.get("departmentcode", "") + p.get("municipalitycode", "")
            out.append(
                GeocodeResult(
                    label=label.strip(),
                    lon=lon,
                    lat=lat,
                    kind=p.get("type") or p.get("_type") or index,
                    citycode=p.get("citycode") or parcel_city or None,
                )
            )
        return out
