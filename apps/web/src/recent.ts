/**
 * Recherches récentes : les dernières parcelles et les derniers lieux cherchés, gardés dans le
 * navigateur (comme « Mes parcelles »). Chacune se rejoue d'un clic et se supprime.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { GeocodeOut } from "./api/client";

export type RecentSearch =
  | { kind: "parcel"; key: string; label: string; insee: string; section: string; numero: string }
  | { kind: "place"; key: string; label: string; place: GeocodeOut };

export const MAX_RECENT = 8;
export const RECENT_KEY = "ilana:recherches-recentes";

type RecentState = {
  items: RecentSearch[];
  /** Ajoute en tête ; une recherche déjà présente remonte au lieu d'être dupliquée. */
  add: (r: RecentSearch) => void;
  remove: (key: string) => void;
  clear: () => void;
};

export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      items: [],
      add: (r) =>
        set((s) => ({
          items: [r, ...s.items.filter((x) => x.key !== r.key)].slice(0, MAX_RECENT),
        })),
      remove: (key) => set((s) => ({ items: s.items.filter((x) => x.key !== key) })),
      clear: () => set({ items: [] }),
    }),
    // createJSONStorage intercepte l'erreur d'un stockage bloqué (navigation privée).
    { name: RECENT_KEY, version: 1, storage: createJSONStorage(() => window.localStorage) },
  ),
);

export const parcelRecent = (
  insee: string,
  section: string,
  numero: string,
  commune: string | null,
): RecentSearch => ({
  kind: "parcel",
  key: `p:${insee}:${section.toUpperCase()}:${Number(numero)}`,
  label:
    `Parcelle ${section.toUpperCase().replace(/^0/, "")} ${Number(numero)}, ${commune ?? "commune"} (${insee})`.replace(
      ", commune (",
      " (",
    ),
  insee,
  section: section.toUpperCase().replace(/^0/, ""),
  numero: String(Number(numero)),
});

export const placeRecent = (place: GeocodeOut): RecentSearch => ({
  kind: "place",
  key: `l:${place.label}`,
  label: place.label,
  place,
});
