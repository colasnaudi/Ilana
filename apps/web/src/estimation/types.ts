// Miroir de packages/core/src/sylva_core/estimation/schemas.py.

export type Group = "resineux" | "feuillus";
export type ConfidenceLevel = "elevee" | "moyenne" | "faible";

export type DbhModel = { form: "power" | "linear"; a: number; b: number; c: number };
export type VolumeModel = { method: "form_factor"; f: number };
export type FertilityClass = {
  code: number;
  label: string;
  site_index: number;
  increment_m3_ha_yr: number;
};
export type Production = {
  reference_age: number;
  curve: { k: number; p: number };
  classes: FertilityClass[];
  default_class: number;
};
export type PriceRange = { low: number; central: number; high: number };
export type PriceCategory = {
  code: string;
  label: string;
  dbh_min: number;
  dbh_max: number;
  price: PriceRange;
};
export type Species = {
  label: string;
  group: Group;
  bdforet_essences?: string[];
  dbh: DbhModel;
  volume: VolumeModel;
  production: Production;
  price_categories: PriceCategory[];
};
export type ConfidenceRules = {
  start: number;
  feuillus_penalty: number;
  dense_stems_per_ha: number;
  dense_penalty: number;
  height_cv_multistorey: number;
  multistorey_penalty: number;
  min_trees: number;
  few_trees_penalty: number;
};
export type SpeciesConfig = {
  version: number;
  calibration_status: string;
  price_unit: string;
  price_reference: string;
  species: Record<string, Species>;
  default_species: string;
  confidence: ConfidenceRules;
};

export type TreesInput = {
  height: ArrayLike<number>;
  crown_diameter_m: ArrayLike<number>;
  regen?: ArrayLike<boolean> | null;
};
export type EstimationParams = {
  species: string;
  age_years?: number | null;
  harvest_rate?: number;
  price_factor?: number;
  price_overrides?: Record<string, PriceRange> | null;
};
export type EstimationInput = { trees: TreesInput; area_ha: number; params: EstimationParams };

export type Range3 = PriceRange;
export type CategoryResult = {
  code: string;
  label: string;
  count: number;
  volume_m3: number;
  value: Range3;
};
export type ConfidenceReason = { code: string; message: string; penalty: number };
export type Confidence = { level: ConfidenceLevel; score: number; reasons: ConfidenceReason[] };
export type EstimationResult = {
  species: string;
  species_label: string;
  group: Group;
  calibration_status: string;
  tree_count: number;
  stems_per_ha: number;
  height_mean_m: number | null;
  h0_m: number | null;
  dbh_mean_cm: number | null;
  basal_area_m2_ha: number;
  volume_m3: number;
  volume_m3_ha: number;
  fertility_class: number | null;
  fertility_label: string | null;
  increment_from_age: boolean;
  increment_m3_ha_yr: number;
  increment_m3_yr: number;
  value: Range3;
  value_per_ha: Range3;
  harvest: { rate: number; volume_m3: number; value: Range3 };
  categories: CategoryResult[];
  height_histogram: { bin_m: number; counts: number[] };
  confidence: Confidence;
  per_tree: {
    dbh_cm: number[];
    volume_m3: number[];
    value_eur: number[];
    category: (string | null)[];
  };
};
