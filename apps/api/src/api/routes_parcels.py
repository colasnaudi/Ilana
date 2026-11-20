import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.concurrency import run_in_threadpool
from shapely.geometry import shape
from sylva_core.estimation.config import species_for_bdforet
from sylva_core.estimation.schemas import SpeciesConfig
from sylva_geodata.bdforet import ForestCoverSource
from sylva_geodata.cadastre import CadastreClient, Parcel
from sylva_geodata.geocoding import GeoplateformeGeocoder
from sylva_geodata.geom import to_l93
from sylva_geodata.http import SourceError

from api.deps import get_bdforet, get_cadastre, get_geocoder, get_species_config
from api.errors import api_error
from api.schemas import ForestCoverOut, GeocodeOut, GeometryIn, ParcelOut

log = logging.getLogger(__name__)
router = APIRouter(tags=["parcelles"])
FOREST_MIN_SHARE = 0.5


def _out(p: Parcel) -> ParcelOut:
    return ParcelOut(
        idu=p.idu,
        code_insee=p.code_insee,
        section=p.section,
        numero=p.numero,
        commune=p.commune,
        contenance_m2=p.contenance_m2,
        area_ha=to_l93(shape(p.geometry)).area / 1e4,
        geometry=p.geometry,
    )


SOURCE_MESSAGES = {
    "cadastre": "Le service du cadastre de l'IGN ne répond pas pour le moment. "
    "Réessayez dans quelques minutes.",
    "bdforet": "La BD Forêt de l'IGN ne répond pas pour le moment. "
    "Réessayez dans quelques minutes.",
    "geocode": "La recherche d'adresse de l'IGN ne répond pas pour le moment. "
    "Réessayez dans quelques minutes.",
}


def _source_error(exc: SourceError, source: str):
    """Message clair pour l'utilisateur ; le détail technique reste dans les journaux."""
    log.warning("Source %s indisponible : %s", source, exc)
    return api_error(502, "source_unavailable", SOURCE_MESSAGES[source])


@router.get("/parcels/search", response_model=ParcelOut)
async def search_parcel(
    insee: Annotated[str, Query(min_length=5, max_length=5, examples=["40094"])],
    section: Annotated[str, Query(min_length=1, max_length=2, examples=["B"])],
    numero: Annotated[str, Query(min_length=1, max_length=4, examples=["141"])],
    cadastre: Annotated[CadastreClient, Depends(get_cadastre)],
) -> ParcelOut:
    try:
        p = await run_in_threadpool(cadastre.search, insee, section, numero)
    except ValueError as exc:
        raise api_error(422, "invalid_reference", str(exc)) from exc
    except SourceError as exc:
        raise _source_error(exc, "cadastre") from exc
    if p is None:
        raise api_error(404, "parcel_not_found", "Aucune parcelle ne correspond à cette référence.")
    return _out(p)


@router.get("/parcels/at", response_model=ParcelOut)
async def parcel_at(
    lon: Annotated[float, Query(ge=-180, le=180)],
    lat: Annotated[float, Query(ge=-90, le=90)],
    cadastre: Annotated[CadastreClient, Depends(get_cadastre)],
) -> ParcelOut:
    try:
        p = await run_in_threadpool(cadastre.at, lon, lat)
    except SourceError as exc:
        raise _source_error(exc, "cadastre") from exc
    if p is None:
        raise api_error(404, "parcel_not_found", "Aucune parcelle cadastrale à cet endroit.")
    return _out(p)


@router.post("/parcels/forest-cover", response_model=ForestCoverOut)
async def forest_cover(
    body: GeometryIn,
    bdforet: Annotated[ForestCoverSource, Depends(get_bdforet)],
    species: Annotated[SpeciesConfig, Depends(get_species_config)],
) -> ForestCoverOut:
    try:
        geom = to_l93(shape(body.geometry))
    except Exception as exc:
        raise api_error(422, "invalid_geometry", "Géométrie GeoJSON invalide.") from exc
    try:
        cover = await run_in_threadpool(bdforet.cover, geom)
    except SourceError as exc:
        raise _source_error(exc, "bdforet") from exc
    code = species_for_bdforet(species, cover.dominant_essence)
    return ForestCoverOut(
        cover=cover,
        suggested_species=code,
        suggested_species_label=species.species[code].label if code else None,
        is_forest=cover.forest_share >= FOREST_MIN_SHARE,
    )


@router.get("/geocode", response_model=list[GeocodeOut])
async def geocode(
    q: Annotated[str, Query(min_length=2, max_length=200)],
    geocoder: Annotated[GeoplateformeGeocoder, Depends(get_geocoder)],
    index: Literal["address", "parcel"] = "address",
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
) -> list[GeocodeOut]:
    try:
        res = await run_in_threadpool(geocoder.search, q, index, limit)
    except SourceError as exc:
        raise _source_error(exc, "geocode") from exc
    return [GeocodeOut(**r.model_dump()) for r in res]
