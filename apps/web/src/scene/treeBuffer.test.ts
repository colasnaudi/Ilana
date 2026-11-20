import { describe, expect, it } from "vitest";
import { TreeBuffer } from "./treeBuffer";

const batch = (ids: number[]) => ({
  id: ids,
  x: ids.map((i) => 376000 + i),
  y: ids.map((i) => 6352000 + i),
  z_ground: ids.map(() => 50),
  height: ids.map((i) => 10 + i),
  crown_area_m2: ids.map(() => 10),
  crown_diameter_m: ids.map(() => 3.5),
  regen: ids.map((i) => i === 0),
});

describe("TreeBuffer", () => {
  it("ajoute des lots, grandit et garde les données", () => {
    const b = new TreeBuffer();
    b.reset(376000, 6352000, 4);
    b.append(batch([0, 1, 2]));
    b.append(batch([3, 4, 5, 6]));
    expect(b.count).toBe(7);
    expect(b.capacity).toBeGreaterThanOrEqual(7);
    const v = b.view();
    expect(Array.from(v.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(v.x[6]).toBe(6); // relatif à l'origine
    expect(v.height[3]).toBe(13);
    expect(v.regen[0]).toBe(1);
  });

  it("reste précis au centimètre en coordonnées relatives", () => {
    const b = new TreeBuffer();
    b.reset(376250.5, 6352450.25);
    b.append({ ...batch([0]), x: [376262.37], y: [6352461.91] });
    expect(b.view().x[0]).toBeCloseTo(11.87, 2);
    expect(b.view().y[0]).toBeCloseTo(11.66, 2);
  });
});
