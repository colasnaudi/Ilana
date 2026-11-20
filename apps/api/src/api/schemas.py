"""Schémas de l'API (exportés dans l'OpenAPI, puis en types TypeScript)."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator
from sylva_core.estimation.schemas import (
    CategoryResult,
    Confidence,
    Group,
    Harvest,
    Histogram,
    PriceRange,
    Range3,
)
from sylva_geodata.bdforet import ForestCover

GeoJSON = dict[str, Any]


class ApiError(BaseModel):
    code: str
    message: str


class ParcelOut(BaseModel):
    idu: str
    code_insee: str
    section: str
    numero: str
    commune: str | None
    contenance_m2: float | None = Field(description="Surface cadastrale déclarée")
    area_ha: float = Field(description="Surface géométrique (Lambert-93)")
    geometry: GeoJSON = Field(description="GeoJSON WGS84")


class GeometryIn(BaseModel):
    geometry: GeoJSON = Field(description="Polygon ou MultiPolygon GeoJSON, WGS84 (lon, lat)")


class ForestCoverOut(BaseModel):
    cover: ForestCover
    suggested_species: str | None
    suggested_species_label: str | None
    is_forest: bool = Field(description="Au moins 50 % de la surface en formation forestière")


class GeocodeOut(BaseModel):
    label: str
    lon: float
    lat: float
    kind: str
    citycode: str | None


class ParcelRef(BaseModel):
    insee: str
    section: str
    numero: str


class EstimationParamsIn(BaseModel):
    species: str
    age_years: float | None = Field(default=None, gt=0, le=400)
    harvest_rate: float = Field(default=0.0, ge=0, le=1)
    price_factor: float = Field(default=1.0, ge=0, le=10)
    price_overrides: dict[str, PriceRange] | None = None


class EstimationCreate(BaseModel):
    geometry: GeoJSON | None = Field(default=None, description="GeoJSON WGS84 (polygone dessiné)")
    parcel: ParcelRef | None = Field(default=None, description="Référence cadastrale")
    parcel_idu: str | None = Field(default=None, description="Identifiant indicatif de la parcelle")
    params: EstimationParamsIn
    source: Literal["cloud", "raster"] = "cloud"

    @model_validator(mode="after")
    def geometry_or_parcel(self) -> "EstimationCreate":
        if self.geometry is None and self.parcel is None:
            raise ValueError("Fournir 'geometry' ou 'parcel'")
        return self


class Indicators(BaseModel):
    """Résultat du modèle d'estimation (sans le détail par arbre)."""

    species: str
    species_label: str
    group: Group
    calibration_status: str
    tree_count: int
    stems_per_ha: float
    height_mean_m: float | None
    h0_m: float | None
    dbh_mean_cm: float | None
    basal_area_m2_ha: float
    volume_m3: float
    volume_m3_ha: float
    fertility_class: int | None
    fertility_label: str | None
    increment_from_age: bool
    increment_m3_ha_yr: float
    increment_m3_yr: float
    value: Range3
    value_per_ha: Range3
    harvest: Harvest
    categories: list[CategoryResult]
    height_histogram: Histogram
    confidence: Confidence


class RunSummary(BaseModel):
    pipeline_version: str
    source: str
    species_group: str
    area_ha: float
    tree_count: int
    regen_count: int
    stems_per_ha: float
    height_mean_m: float | None
    height_max_m: float | None
    canopy_cover: float
    lidar_tiles: list[str]
    lidar_acquisition: list[str]
    point_count: int | None
    point_density_m2: float | None
    grid: dict[str, Any]
    timings_s: dict[str, float]


Status = Literal["queued", "running", "done", "error"]


class EstimationOut(BaseModel):
    id: uuid.UUID
    run_id: uuid.UUID
    status: Status
    stage: str | None
    pct: float
    cached: bool = Field(description="Résultat (ou traitement en cours) réutilisé")
    created_at: datetime
    parcel_idu: str | None
    params: EstimationParamsIn
    area_ha: float
    geometry: GeoJSON = Field(description="GeoJSON WGS84")
    geometry_l93: GeoJSON = Field(description="GeoJSON Lambert-93 (EPSG:2154), pour la 3D")
    summary: RunSummary | None
    indicators: Indicators | None
    error: ApiError | None
    disclaimer: str


class TreesColumns(BaseModel):
    """Arbres en colonnes. Coordonnées Lambert-93 absolues."""

    count: int
    id: list[int]
    x: list[float]
    y: list[float]
    z_ground: list[float]
    height: list[float]
    crown_area_m2: list[float]
    crown_diameter_m: list[float]
    regen: list[bool]


class TerrainOut(BaseModel):
    xmin: float = Field(description="Bord ouest de la grille (Lambert-93)")
    ymax: float = Field(description="Bord nord de la grille (Lambert-93)")
    step: float = Field(description="Pas de la grille (m)")
    width: int
    height: int
    z_min: float
    z_max: float
    encoding: Literal["float32-le-base64"] = "float32-le-base64"
    z: str = Field(description="Altitudes, float32 petit-boutiste, ligne 0 au nord, en base64")


DISCLAIMER = (
    "Estimation indicative calculée automatiquement à partir de données publiques (LiDAR HD IGN, "
    "BD Forêt, cadastre) et de coefficients à calibrer. Ne remplace pas une expertise forestière."
)
