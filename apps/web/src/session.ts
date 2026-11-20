import { create } from "zustand";
import type { EstimationOut, TreesBatch } from "./api/client";
import type { EstimationParams } from "./estimation";
import type { StreamState } from "./hooks/useEstimationStream";
import { bbox, type AreaGeometry } from "./lib/geo";
import { TreeBuffer } from "./scene/treeBuffer";

export type View = "map" | "3d";
export type ColorMode = "height" | "volume" | "value";

/** Arbres de l'estimation en cours (unique, hors de React). */
export const treeBuffer = new TreeBuffer();

type Session = {
  /** Estimation renvoyée à la création (géométrie Lambert-93, paramètres). */
  estimation: EstimationOut | null;
  /** Paramètres d'estimation courants (modifiables sans relancer le traitement, phase 7). */
  params: EstimationParams | null;
  stream: StreamState | null;
  /** Incrémenté à chaque lot d'arbres reçu : les vues qui lisent treeBuffer s'y abonnent. */
  treesVersion: number;
  view: View;
  colorMode: ColorMode;
  hovered: number | null; // index dans treeBuffer
  pinned: number | null;
  pointer: { x: number; y: number } | null;

  start: (est: EstimationOut) => void;
  clear: () => void;
  addTrees: (b: TreesBatch) => void;
  setStream: (s: StreamState) => void;
  setView: (v: View) => void;
  setParams: (p: Partial<EstimationParams>) => void;
  resetParams: () => void;
  setColorMode: (m: ColorMode) => void;
  hover: (i: number | null, pointer?: { x: number; y: number } | null) => void;
  pin: (i: number | null) => void;
};

export const useSession = create<Session>((set) => ({
  estimation: null,
  params: null,
  stream: null,
  treesVersion: 0,
  view: "map",
  colorMode: "height",
  hovered: null,
  pinned: null,
  pointer: null,

  start: (estimation) => {
    const [x0, y0, x1, y1] = bbox(estimation.geometry_l93 as unknown as AreaGeometry);
    const areaHa = estimation.area_ha;
    treeBuffer.reset(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      Math.min(400_000, Math.max(2048, areaHa * 1200)),
    );
    set((s) => ({
      estimation,
      params: { ...estimation.params } as EstimationParams,
      stream: null,
      treesVersion: s.treesVersion + 1,
      view: "3d",
      hovered: null,
      pinned: null,
    }));
  },
  clear: () =>
    set({ estimation: null, params: null, stream: null, view: "map", hovered: null, pinned: null }),
  addTrees: (b) => {
    treeBuffer.append(b);
    set((s) => ({ treesVersion: s.treesVersion + 1 }));
  },
  setStream: (stream) => set({ stream }),
  setView: (view) => set({ view }),
  setParams: (p) => set((s) => (s.params ? { params: { ...s.params, ...p } } : {})),
  resetParams: () =>
    set((s) => (s.estimation ? { params: { ...s.estimation.params } as EstimationParams } : {})),
  setColorMode: (colorMode) => set({ colorMode }),
  hover: (hovered, pointer = null) => set({ hovered, pointer }),
  pin: (pinned) => set({ pinned }),
}));
