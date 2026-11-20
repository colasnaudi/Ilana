import type { EstimationResult, SpeciesConfig } from "../estimation";
import type { CategoryBar } from "./Bars";
import { nf } from "../lib/labels";

/** Arrondi lisible d'un montant : à la centaine sous 100 000 €, au millier au-delà. */
export function roundEuro(v: number): number {
  const step = v >= 100_000 ? 1000 : v >= 1000 ? 100 : 10;
  return Math.round(v / step) * step;
}

export const euros = (v: number) => `${nf(roundEuro(v))} €`;

export function rangeText(r: { low: number; high: number }) {
  return `${nf(roundEuro(r.low))} à ${nf(roundEuro(r.high))} €`;
}

export const CONFIDENCE_LABEL: Record<string, string> = {
  elevee: "Confiance élevée",
  moyenne: "Confiance moyenne",
  faible: "Confiance faible",
};

/** Indicateurs clés, dans l'ordre d'affichage et d'impression. */
export function keyIndicators(r: EstimationResult): [string, string, string?][] {
  const opt = (v: number | null, d: number, unit: string) =>
    v === null ? "—" : `${nf(v, d)} ${unit}`;
  return [
    ["Arbres", nf(r.tree_count), `${nf(r.stems_per_ha)} tiges/ha`],
    ["Hauteur moyenne", opt(r.height_mean_m, 1, "m")],
    ["Hauteur dominante H0", opt(r.h0_m, 1, "m"), "100 plus gros arbres/ha"],
    ["Diamètre moyen estimé", opt(r.dbh_mean_cm, 0, "cm")],
    ["Surface terrière", `${nf(r.basal_area_m2_ha, 1)} m²/ha`],
    ["Volume sur pied", `${nf(r.volume_m3)} m³`, `${nf(r.volume_m3_ha)} m³/ha`],
    [
      "Accroissement",
      `${nf(r.increment_m3_ha_yr, 1)} m³/ha/an`,
      r.increment_from_age ? (r.fertility_label ?? undefined) : "classe de fertilité par défaut",
    ],
  ];
}

export function categoryBars(r: EstimationResult, cfg: SpeciesConfig | undefined): CategoryBar[] {
  const cats = cfg?.species[r.species]?.price_categories ?? [];
  return r.categories.map((c) => {
    const def = cats.find((k) => k.code === c.code);
    const range = !def
      ? ""
      : def.dbh_max >= 999
        ? `≥ ${nf(def.dbh_min)} cm`
        : `${nf(def.dbh_min)}–${nf(def.dbh_max)} cm`;
    return {
      code: c.code,
      label: c.label,
      range,
      count: c.count,
      volume: c.volume_m3,
      valueLow: c.value.low,
      valueHigh: c.value.high,
    };
  });
}
