import { create } from "zustand";
import type { ParcelOut } from "./api/client";
import type { AreaGeometry, Position } from "./lib/geo";
import { useSession } from "./session";

export type Basemap = "ortho" | "plan";
/** Contenu du panneau latéral : la parcelle en cours, ou « Mes parcelles ». */
export type Panel = "parcel" | "portfolio";

/** Zone choisie : une parcelle cadastrale, ou un polygone dessiné à la main. */
export type Selection =
  | { kind: "parcel"; parcel: ParcelOut; geometry: AreaGeometry }
  | { kind: "drawn"; geometry: AreaGeometry };

type State = {
  basemap: Basemap;
  selection: Selection | null;
  /** Incrémenté à chaque nouvelle sélection (réinitialise les formulaires liés). */
  selectionSeq: number;
  drawing: boolean;
  draft: Position[];
  /** Demande de recentrage de la carte (incrémentée pour déclencher l'effet). */
  focus: { bbox: [number, number, number, number]; seq: number } | null;
  notice: Notice | null;
  panel: Panel;
  /** Incrémenté pour rendre la main à la barre de recherche (« Changer de parcelle »). */
  searchSeq: number;
  /** Téléphone : feuille du panneau agrandie. Refermée à chaque nouvelle sélection. */
  sheetOpen: boolean;

  setBasemap: (b: Basemap) => void;
  select: (s: Selection | null) => void;
  startDrawing: () => void;
  addPoint: (p: Position) => void;
  undoPoint: () => void;
  cancelDrawing: () => void;
  finishDrawing: (g: AreaGeometry) => void;
  focusOn: (bbox: [number, number, number, number]) => void;
  notify: (n: Notice | null) => void;
  setPanel: (p: Panel) => void;
  requestSearch: () => void;
  setSheetOpen: (open: boolean) => void;
};

export type Notice = { tone: "info" | "error"; text: string };

export const useStore = create<State>((set) => ({
  basemap: "ortho",
  selection: null,
  selectionSeq: 0,
  drawing: false,
  draft: [],
  focus: null,
  notice: null,
  // /carte?vue=mes-parcelles (lien de l'accueil) ouvre directement « Mes parcelles ».
  panel:
    new URLSearchParams(window.location.search).get("vue") === "mes-parcelles"
      ? "portfolio"
      : "parcel",

  setBasemap: (basemap) => set({ basemap }),
  // Changer de zone ferme l'estimation en cours (session).
  select: (selection) => {
    useSession.getState().clear();
    set((s) => ({ selection, selectionSeq: s.selectionSeq + 1, sheetOpen: false }));
  },
  startDrawing: () => {
    useSession.getState().clear();
    set({ drawing: true, draft: [], selection: null });
  },
  addPoint: (p) => set((s) => ({ draft: [...s.draft, p] })),
  undoPoint: () => set((s) => ({ draft: s.draft.slice(0, -1) })),
  cancelDrawing: () => set({ drawing: false, draft: [] }),
  finishDrawing: (geometry) => {
    useSession.getState().clear();
    set((s) => ({
      drawing: false,
      draft: [],
      selection: { kind: "drawn", geometry },
      selectionSeq: s.selectionSeq + 1,
    }));
  },
  focusOn: (bbox) => set((s) => ({ focus: { bbox, seq: (s.focus?.seq ?? 0) + 1 } })),
  notify: (notice) => set({ notice }),
  setPanel: (panel) => set({ panel }),
  searchSeq: 0,
  requestSearch: () => set((s) => ({ searchSeq: s.searchSeq + 1 })),
  sheetOpen: false,
  setSheetOpen: (sheetOpen) => set({ sheetOpen }),
}));
