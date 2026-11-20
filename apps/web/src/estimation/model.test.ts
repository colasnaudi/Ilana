import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { estimate } from "./model";
import type { SpeciesConfig } from "./types";

const CONFIG = parse(
  readFileSync(resolve(__dirname, "../../../../shared/config/species.yaml"), "utf8"),
) as SpeciesConfig;

describe("estimate", () => {
  it("calcule un arbre à la main", () => {
    const r = estimate(
      {
        trees: { height: [16], crown_diameter_m: [4] },
        area_ha: 1,
        params: { species: "pin_maritime" },
      },
      CONFIG,
    );
    const v = 0.45 * (Math.PI / 4) * 0.256 * 0.256 * 16;
    expect(r.per_tree.dbh_cm[0]).toBeCloseTo(25.6, 10);
    expect(r.volume_m3).toBeCloseTo(v, 12);
    expect(r.per_tree.category[0]).toBe("PBO");
  });

  it("accepte des tableaux typés (format binaire des arbres)", () => {
    const r = estimate(
      {
        trees: { height: new Float32Array([16, 18]), crown_diameter_m: new Float32Array([4, 5]) },
        area_ha: 0.5,
        params: { species: "pin_maritime" },
      },
      CONFIG,
    );
    expect(r.tree_count).toBe(2);
  });

  it("recalcule 50 000 arbres en moins de 50 ms", () => {
    const n = 50_000;
    const h = new Float32Array(n).map((_, i) => 10 + (i % 15));
    const c = new Float32Array(n).map((_, i) => 2 + (i % 5));
    const t0 = performance.now();
    estimate(
      {
        trees: { height: h, crown_diameter_m: c },
        area_ha: 100,
        params: { species: "pin_maritime", age_years: 30 },
      },
      CONFIG,
    );
    expect(performance.now() - t0).toBeLessThan(50);
  });

  it("refuse une essence inconnue", () => {
    expect(() =>
      estimate(
        { trees: { height: [], crown_diameter_m: [] }, area_ha: 1, params: { species: "x" } },
        CONFIG,
      ),
    ).toThrow("Essence inconnue");
  });
});
