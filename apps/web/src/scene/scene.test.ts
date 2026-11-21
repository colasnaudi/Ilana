import { describe, expect, it } from "vitest";
import { RESIN_RGB, ramp, robustDomain, treeColors } from "./colors";
import { broadleafGeometry, coniferGeometry } from "./treeGeometry";
import { decodeTerrain, sampleTerrain } from "./terrainGrid";

describe("couleurs", () => {
  it("rampe bornée et monotone en luminosité", () => {
    const lum = (t: number) => ramp(t).reduce((a, b) => a + b, 0);
    expect(ramp(-1)).toEqual(ramp(0));
    expect(ramp(2)).toEqual(ramp(1));
    // Rampe canopy : les arbres les plus hauts sont les plus clairs (fond night).
    expect(lum(0)).toBeLessThan(lum(0.5));
    expect(lum(0.5)).toBeLessThan(lum(1));
  });

  it("domaine robuste aux valeurs extrêmes", () => {
    const v = Array.from({ length: 100 }, (_, i) => i);
    v[99] = 10_000;
    const [lo, hi] = robustDomain(v);
    expect(lo).toBe(1);
    expect(hi).toBeLessThan(100);
    expect(robustDomain([5, 5, 5])).toEqual([5, 6]);
  });

  it("surligne en résine l'arbre survolé", () => {
    const c = treeColors([1, 2, 3], [1, 3], [1, null]);
    expect(Array.from(c.subarray(3, 6))).toEqual(RESIN_RGB.map((x) => Math.fround(x)));
    expect(Array.from(c.subarray(0, 3))).toEqual(ramp(0).map((x) => Math.fround(x)));
  });
});

describe("terrain", () => {
  // Grille 2 x 2, pas de 10 m : z = x/10 (pente vers l'est), ligne 0 au nord.
  const z = new Float32Array([0, 1, 0, 1]);
  const b64 = btoa(String.fromCharCode(...new Uint8Array(z.buffer)));
  const g = decodeTerrain({
    xmin: 0,
    ymax: 20,
    step: 10,
    width: 2,
    height: 2,
    z_min: 0,
    z_max: 1,
    encoding: "float32-le-base64",
    z: b64,
  });

  it("décode la grille", () => {
    expect(Array.from(g.z)).toEqual([0, 1, 0, 1]);
  });

  it("interpole entre les centres de cellules et borne aux bords", () => {
    expect(sampleTerrain(g, 5, 15)).toBeCloseTo(0); // centre de la cellule nord-ouest
    expect(sampleTerrain(g, 10, 10)).toBeCloseTo(0.5);
    expect(sampleTerrain(g, -50, 10)).toBeCloseTo(0);
    expect(sampleTerrain(g, 99, 10)).toBeCloseTo(1);
  });
});

describe("géométries d'arbres", () => {
  it.each([
    ["résineux", coniferGeometry],
    ["feuillus", broadleafGeometry],
  ])("%s : unitaire, légère, colorée par sommet", (_n, make) => {
    const geo = make();
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    expect(bb.min.y).toBeCloseTo(0, 1);
    expect(bb.max.y).toBeGreaterThan(0.95);
    expect(bb.max.y).toBeLessThan(1.05);
    expect(bb.max.x - bb.min.x).toBeLessThanOrEqual(1.01);
    const triangles = geo.getAttribute("position").count / 3;
    expect(triangles).toBeLessThan(120); // 50 000 arbres → moins de 6 M de triangles
    expect(geo.getAttribute("color").count).toBe(geo.getAttribute("position").count);
  });
});
