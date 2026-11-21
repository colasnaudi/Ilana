import { describe, expect, it } from "vitest";
import {
  areaHa,
  bbox,
  closeRing,
  formatArea,
  parseCadastralRef,
  parseCommuneRef,
  selfIntersects,
  type Position,
} from "./geo";
import parcel from "../../../../data/samples/400940000B0141/parcel.geojson?raw";

describe("areaHa", () => {
  it("retrouve la surface Lambert-93 de la parcelle d'exemple (2,43 ha) à 0,5 % près", () => {
    const geom = JSON.parse(parcel).geometry;
    expect(areaHa(geom)).toBeGreaterThan(2.43 * 0.995);
    expect(areaHa(geom)).toBeLessThan(2.43 * 1.005);
  });

  it("déduit les trous", () => {
    const outer: Position[] = [
      [0, 0],
      [0.01, 0],
      [0.01, 0.01],
      [0, 0.01],
      [0, 0],
    ];
    const hole: Position[] = [
      [0.004, 0.004],
      [0.006, 0.004],
      [0.006, 0.006],
      [0.004, 0.006],
      [0.004, 0.004],
    ];
    const full = areaHa({ type: "Polygon", coordinates: [outer] });
    const holed = areaHa({ type: "Polygon", coordinates: [outer, hole] });
    expect(holed / full).toBeCloseTo(0.96, 2);
  });
});

describe("parseCadastralRef", () => {
  it.each([
    ["400940000B0141", { insee: "40094", section: "0B", numero: "0141" }],
    ["40094 B 141", { insee: "40094", section: "B", numero: "141" }],
    ["40094-0b-0141", { insee: "40094", section: "0B", numero: "0141" }],
    ["2A004 AB 12", { insee: "2A004", section: "AB", numero: "12" }],
  ])("%s", (text, ref) => {
    expect(parseCadastralRef(text)).toEqual(ref);
  });

  it("ignore une adresse", () => {
    expect(parseCadastralRef("12 rue des Pins, Escource")).toBeNull();
    expect(parseCadastralRef("Escource")).toBeNull();
  });
});

describe("dessin", () => {
  const square: Position[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  it("ferme l'anneau", () => {
    expect(closeRing(square)!.coordinates[0]).toHaveLength(5);
    expect(closeRing(square.slice(0, 2))).toBeNull();
  });
  it("détecte un tracé en nœud papillon", () => {
    expect(selfIntersects(square)).toBe(false);
    expect(
      selfIntersects([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
      ]),
    ).toBe(true);
  });
  it("calcule l'emprise", () => {
    expect(bbox(closeRing(square)!)).toEqual([0, 0, 1, 1]);
  });
});

describe("formatArea", () => {
  it("formate en français", () => {
    expect(formatArea(2.4312).replace(/\s/g, " ")).toBe("2,43 ha");
    expect(formatArea(0.125).replace(/\s/g, " ")).toBe("1 250 m²");
  });
});

import { densifyRing, pointInArea } from "./geo";

describe("pointInArea / densifyRing", () => {
  const sq: Position[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ];
  const hole: Position[] = [
    [4, 4],
    [6, 4],
    [6, 6],
    [4, 6],
    [4, 4],
  ];
  it("respecte les trous", () => {
    const g = { type: "Polygon" as const, coordinates: [sq, hole] };
    expect(pointInArea(2, 2, g)).toBe(true);
    expect(pointInArea(5, 5, g)).toBe(false);
    expect(pointInArea(12, 5, g)).toBe(false);
  });
  it("densifie un contour", () => {
    const d = densifyRing(sq, 2.5);
    expect(d.length).toBe(17);
    expect(d.at(-1)).toEqual([0, 0]);
  });
});

describe("parseCommuneRef", () => {
  it.each([
    ["Escource B 141", { commune: "Escource", section: "B", numero: "141" }],
    ["escource b141", { commune: "escource", section: "B", numero: "141" }],
    [
      "Saint-Paul-lès-Dax, section AB n° 12",
      { commune: "Saint-Paul-lès-Dax", section: "AB", numero: "12" },
    ],
  ])("%s", (text, ref) => {
    expect(parseCommuneRef(text)).toEqual(ref);
  });
  it("laisse les références à code commune et les adresses", () => {
    expect(parseCommuneRef("40094 B 141")).toBeNull();
    expect(parseCommuneRef("12 rue des Pins")).toBeNull();
    expect(parseCommuneRef("Escource")).toBeNull();
  });
});
