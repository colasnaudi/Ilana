import { useMemo } from "react";
import { BufferAttribute, BufferGeometry, DoubleSide } from "three";
import { pointInArea, type AreaGeometry } from "../lib/geo";
import type { TerrainGrid } from "./terrainGrid";

// Sol forestier (aiguilles, sable) un ton sous les arbres, sur le fond night.
const INSIDE: [number, number, number] = [0.42, 0.37, 0.26];
const OUTSIDE: [number, number, number] = [0.13, 0.17, 0.14]; // hors parcelle, assombri comme en 2D

/** Maillage du MNT en coordonnées locales (x est, y altitude, z sud). */
export function Terrain({
  grid,
  origin,
  parcel,
}: {
  grid: TerrainGrid;
  origin: [number, number];
  parcel: AreaGeometry;
}) {
  const geometry = useMemo(() => {
    const { width: w, height: h, step, xmin, ymax, z } = grid;
    const pos = new Float32Array(w * h * 3);
    const col = new Float32Array(w * h * 3);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const i = r * w + c;
        const X = xmin + (c + 0.5) * step;
        const Y = ymax - (r + 0.5) * step;
        pos[i * 3] = X - origin[0];
        pos[i * 3 + 1] = z[i]!;
        pos[i * 3 + 2] = -(Y - origin[1]);
        col.set(pointInArea(X, Y, parcel) ? INSIDE : OUTSIDE, i * 3);
      }
    }
    const idx = new Uint32Array((w - 1) * (h - 1) * 6);
    let k = 0;
    for (let r = 0; r < h - 1; r++) {
      for (let c = 0; c < w - 1; c++) {
        const a = r * w + c;
        const b = a + 1;
        const d = a + w;
        const e = d + 1;
        idx.set([a, d, b, b, d, e], k);
        k += 6;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("color", new BufferAttribute(col, 3));
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeVertexNormals();
    return g;
  }, [grid, origin, parcel]);

  return (
    <mesh geometry={geometry}>
      <meshLambertMaterial vertexColors side={DoubleSide} />
    </mesh>
  );
}
