"""Schémas de configuration, d'entrée et de sortie du modèle d'estimation."""

from typing import Literal

from pydantic import BaseModel, Field

Group = Literal["resineux", "feuillus"]
ConfidenceLevel = Literal["elevee", "moyenne", "faible"]


# --- Configuration (shared/config/species.yaml) ---
class DbhModel(BaseModel):
    form: Literal["power", "linear"]
    a: float
    b: float
    c: float


class VolumeModel(BaseModel):
    method: Literal["form_factor"]
    f: float


class Curve(BaseModel):
    k: float
    p: float


class FertilityClass(BaseModel):
    code: int
    label: str
    site_index: float
    increment_m3_ha_yr: float


class Production(BaseModel):
    reference_age: float
    curve: Curve
    classes: list[FertilityClass]
    default_class: int


class PriceRange(BaseModel):
    low: float
    central: float
    high: float


class PriceCategory(BaseModel):
    code: str
    label: str
    dbh_min: float
    dbh_max: float
    price: PriceRange


class Species(BaseModel):
    label: str
    group: Group
    bdforet_essences: list[str] = []
    dbh: DbhModel
    volume: VolumeModel
    production: Production
    price_categories: list[PriceCategory]


class ConfidenceRules(BaseModel):
    start: int
    feuillus_penalty: int
    dense_stems_per_ha: float
    dense_penalty: int
    height_cv_multistorey: float
    multistorey_penalty: int
    min_trees: int
    few_trees_penalty: int


class SpeciesConfig(BaseModel):
    version: int
    calibration_status: str
    price_unit: str
    price_reference: str
    species: dict[str, Species]
    default_species: str
    confidence: ConfidenceRules


# --- Entrées ---
class TreesInput(BaseModel):
    height: list[float]
    crown_diameter_m: list[float]
    regen: list[bool] | None = None


class EstimationParams(BaseModel):
    species: str
    age_years: float | None = Field(default=None, gt=0)
    harvest_rate: float = Field(default=0.0, ge=0, le=1)
    price_factor: float = Field(default=1.0, ge=0)
    price_overrides: dict[str, PriceRange] | None = None


class EstimationInput(BaseModel):
    trees: TreesInput
    area_ha: float = Field(gt=0)
    params: EstimationParams


# --- Sorties ---
class Range3(BaseModel):
    low: float
    central: float
    high: float


class CategoryResult(BaseModel):
    code: str
    label: str
    count: int
    volume_m3: float
    value: Range3


class Harvest(BaseModel):
    rate: float
    volume_m3: float
    value: Range3


class Histogram(BaseModel):
    bin_m: float
    counts: list[int]


class ConfidenceReason(BaseModel):
    code: str
    message: str
    penalty: int


class Confidence(BaseModel):
    level: ConfidenceLevel
    score: int
    reasons: list[ConfidenceReason]


class PerTree(BaseModel):
    dbh_cm: list[float]
    volume_m3: list[float]
    value_eur: list[float]  # valeur centrale
    category: list[str | None]


class EstimationResult(BaseModel):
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
    per_tree: PerTree
