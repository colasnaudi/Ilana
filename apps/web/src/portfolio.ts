/**
 * « Mes parcelles » : parcelles estimées que l'utilisateur garde pour additionner ses terres.
 *
 * Conservées dans le navigateur (localStorage) : pas de compte utilisateur dans l'application.
 * Chaque entrée garde la zone (pour la rouvrir), les réglages et un instantané des résultats
 * calculés au moment de l'ajout.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ConfidenceLevel, EstimationParams, EstimationResult } from "./estimation";
import type { Selection } from "./store";

export type Range = { low: number; central: number; high: number };

export type ParcelSnapshot = {
  area_ha: number;
  tree_count: number;
  volume_m3: number;
  /** Accroissement total de la parcelle (m³/an). */
  increment_m3_yr: number;
  value: Range;
  species_label: string;
  confidence: ConfidenceLevel;
};

export type SavedParcel = {
  /** Identifiant cadastral (IDU), ou « zone-<empreinte du contour> » pour une zone dessinée. */
  key: string;
  label: string;
  place: string | null;
  selection: Selection;
  estimationId: string;
  params: EstimationParams;
  savedAt: string;
  snapshot: ParcelSnapshot;
};

export function snapshotOf(r: EstimationResult, areaHa: number): ParcelSnapshot {
  return {
    area_ha: areaHa,
    tree_count: r.tree_count,
    volume_m3: r.volume_m3,
    increment_m3_yr: r.increment_m3_ha_yr * areaHa,
    value: { low: r.value.low, central: r.value.central, high: r.value.high },
    species_label: r.species_label,
    confidence: r.confidence.level,
  };
}

/** Empreinte FNV-1a du contour (coordonnées au millionième de degré, environ 10 cm). */
function geometryHash(g: unknown): string {
  const s = JSON.stringify(g, (_, v) => (typeof v === "number" ? Math.round(v * 1e6) : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Clé stable d'une zone : la même parcelle rouverte retrouve son entrée. */
export function parcelKey(selection: Selection): string {
  return selection.kind === "parcel"
    ? selection.parcel.idu
    : `zone-${geometryHash(selection.geometry)}`;
}

export function parcelLabel(selection: Selection): { label: string; place: string | null } {
  if (selection.kind === "drawn") return { label: "Zone dessinée", place: null };
  const p = selection.parcel;
  return {
    label: `Parcelle ${p.section.replace(/^0/, "")} ${Number(p.numero)}`,
    place: `${p.commune} (${p.code_insee})`,
  };
}

export type Totals = {
  count: number;
  area_ha: number;
  tree_count: number;
  volume_m3: number;
  increment_m3_yr: number;
  value: Range;
  /** Niveau de confiance le plus faible des parcelles : le total n'est pas plus sûr. */
  confidence: ConfidenceLevel | null;
};

const CONF_ORDER: ConfidenceLevel[] = ["faible", "moyenne", "elevee"];

/**
 * Somme des parcelles. Les bornes basses s'additionnent entre elles (de même pour les hautes) :
 * les écarts viennent surtout des coefficients et des prix, communs à toutes les parcelles,
 * donc ils ne se compensent pas d'une parcelle à l'autre.
 */
export function totalsOf(items: SavedParcel[]): Totals {
  const t: Totals = {
    count: items.length,
    area_ha: 0,
    tree_count: 0,
    volume_m3: 0,
    increment_m3_yr: 0,
    value: { low: 0, central: 0, high: 0 },
    confidence: null,
  };
  for (const { snapshot: s } of items) {
    t.area_ha += s.area_ha;
    t.tree_count += s.tree_count;
    t.volume_m3 += s.volume_m3;
    t.increment_m3_yr += s.increment_m3_yr;
    t.value.low += s.value.low;
    t.value.central += s.value.central;
    t.value.high += s.value.high;
    if (
      t.confidence === null ||
      CONF_ORDER.indexOf(s.confidence) < CONF_ORDER.indexOf(t.confidence)
    )
      t.confidence = s.confidence;
  }
  return t;
}

type PortfolioState = {
  items: SavedParcel[];
  /** Ajoute la parcelle, ou remplace l'entrée de même clé (résultats mis à jour). */
  save: (p: SavedParcel) => void;
  remove: (key: string) => void;
};

export const STORAGE_KEY = "ilana:mes-parcelles";

export const usePortfolio = create<PortfolioState>()(
  persist(
    (set) => ({
      items: [],
      save: (p) =>
        set((s) => {
          const i = s.items.findIndex((x) => x.key === p.key);
          if (i < 0) return { items: [...s.items, p] };
          const items = s.items.slice();
          items[i] = p;
          return { items };
        }),
      remove: (key) => set((s) => ({ items: s.items.filter((x) => x.key !== key) })),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      // createJSONStorage intercepte l'erreur d'un stockage bloqué (navigation privée) :
      // la liste vit alors le temps de la page.
      storage: createJSONStorage(() => window.localStorage),
    },
  ),
);
