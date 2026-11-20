import type { EstimationOut, TreesBatch } from "../api/client";
import { useSession } from "../session";
import type { TerrainGrid } from "./terrainGrid";

/**
 * Mode démonstration (?demo3d=50000) : N arbres synthétiques sur un relief vallonné, diffusés
 * par lots de 2 000 comme le ferait le serveur. Sert à mesurer la fluidité de la scène 3D sans
 * traiter une vraie parcelle de 100 ha. Aucune donnée n'est envoyée au serveur.
 */
export function startDemo(n: number): TerrainGrid {
  const X0 = 376000;
  const Y0 = 6352000;
  const areaHa = n / 500; // 500 tiges/ha
  const side = Math.sqrt(areaHa * 10_000);
  const step = side > 700 ? 5 : 2;
  const pad = 20;
  const w = Math.ceil((side + 2 * pad) / step);
  const h = w;
  const xmin = X0 - pad;
  const ymax = Y0 + side + pad;
  const zAt = (x: number, y: number) =>
    48 + 6 * Math.sin((x - X0) / 140) + 4 * Math.cos((y - Y0) / 95) + 2 * Math.sin((x + y) / 60);
  const z = new Float32Array(w * h);
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      const v = zAt(xmin + (c + 0.5) * step, ymax - (r + 0.5) * step);
      z[r * w + c] = v;
      zMin = Math.min(zMin, v);
      zMax = Math.max(zMax, v);
    }
  const grid: TerrainGrid = { xmin, ymax, step, width: w, height: h, zMin, zMax, z };

  const square = [
    [X0, Y0],
    [X0 + side, Y0],
    [X0 + side, Y0 + side],
    [X0, Y0 + side],
    [X0, Y0],
  ];
  const est = {
    id: `demo-${n}`,
    run_id: "demo",
    status: "running",
    area_ha: areaHa,
    params: { species: "pin_maritime", harvest_rate: 0, price_factor: 1 },
    geometry_l93: { type: "Polygon", coordinates: [square] },
  } as unknown as EstimationOut;
  useSession.getState().start(est);

  // Générateur pseudo-aléatoire déterministe.
  let seed = 42;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const spacing = Math.sqrt((side * side) / n);
  const perRow = Math.floor(side / spacing);
  const trees: TreesBatch[] = [];
  let batch: TreesBatch = emptyBatch();
  for (let i = 0; i < n; i++) {
    const x = X0 + ((i % perRow) + 0.5) * spacing + (rnd() - 0.5) * spacing * 0.6;
    const y = Y0 + (Math.floor(i / perRow) + 0.5) * spacing + (rnd() - 0.5) * spacing * 0.6;
    const ht = 13 + 6 * Math.sin((x - X0) / 300) * Math.cos((y - Y0) / 260) + rnd() * 5;
    batch.id.push(i);
    batch.x.push(x);
    batch.y.push(y);
    batch.z_ground.push(zAt(x, y));
    batch.height.push(ht);
    batch.crown_diameter_m.push(2.5 + ht * 0.12 + rnd());
    batch.crown_area_m2.push(10);
    batch.regen.push(false);
    if (batch.id.length === 2000 || i === n - 1) {
      trees.push(batch);
      batch = emptyBatch();
    }
  }
  const s = useSession.getState();
  s.setStream(stream("running", "detection", 0, 0));
  let k = 0;
  let sent = 0;
  const timer = setInterval(() => {
    const b = trees[k++];
    if (!b) {
      clearInterval(timer);
      useSession.getState().setStream(stream("done", "termine", 100, sent));
      return;
    }
    useSession.getState().addTrees(b);
    sent += b.id.length;
    useSession.getState().setStream(stream("running", "detection", (100 * k) / trees.length, sent));
  }, 40);
  return grid;
}

function emptyBatch(): TreesBatch {
  return {
    id: [],
    x: [],
    y: [],
    z_ground: [],
    height: [],
    crown_area_m2: [],
    crown_diameter_m: [],
    regen: [],
  };
}

function stream(status: "running" | "done", stage: string, pct: number, treeCount: number) {
  return {
    status,
    stage,
    pct,
    treeCount,
    terrainReady: true,
    result: null,
    error: null,
    errorCode: null,
  };
}
