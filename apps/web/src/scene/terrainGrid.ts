import type { TerrainOut } from "../api/client";

export type TerrainGrid = {
  xmin: number;
  ymax: number;
  step: number;
  width: number;
  height: number;
  zMin: number;
  zMax: number;
  z: Float32Array; // ligne 0 au nord, valeurs aux centres de cellules
};

export function decodeTerrain(t: TerrainOut): TerrainGrid {
  const bin = atob(t.z);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return {
    xmin: t.xmin,
    ymax: t.ymax,
    step: t.step,
    width: t.width,
    height: t.height,
    zMin: t.z_min,
    zMax: t.z_max,
    z: new Float32Array(bytes.buffer),
  };
}

/** Altitude interpolée (bilinéaire) en un point Lambert-93, bornée à la grille. */
export function sampleTerrain(g: TerrainGrid, x: number, y: number): number {
  const fc = Math.min(Math.max((x - g.xmin) / g.step - 0.5, 0), g.width - 1);
  const fr = Math.min(Math.max((g.ymax - y) / g.step - 0.5, 0), g.height - 1);
  const c0 = Math.floor(fc);
  const r0 = Math.floor(fr);
  const c1 = Math.min(c0 + 1, g.width - 1);
  const r1 = Math.min(r0 + 1, g.height - 1);
  const tx = fc - c0;
  const ty = fr - r0;
  const at = (r: number, c: number) => g.z[r * g.width + c]!;
  const top = at(r0, c0) * (1 - tx) + at(r0, c1) * tx;
  const bottom = at(r1, c0) * (1 - tx) + at(r1, c1) * tx;
  return top * (1 - ty) + bottom * ty;
}
