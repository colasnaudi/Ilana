import { beforeEach, describe, expect, it } from "vitest";
import type { ParcelOut } from "./api/client";
import type { AreaGeometry } from "./lib/geo";
import {
  parcelKey,
  parcelLabel,
  totalsOf,
  usePortfolio,
  type ParcelSnapshot,
  type SavedParcel,
} from "./portfolio";
import { portfolioCsv } from "./results/exportCsv";
import type { Selection } from "./store";

const square: AreaGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [-1.05, 44.19],
      [-1.04, 44.19],
      [-1.04, 44.2],
      [-1.05, 44.19],
    ],
  ],
};
const parcel = (idu: string): Selection => ({
  kind: "parcel",
  geometry: square,
  parcel: {
    idu,
    code_insee: "40094",
    commune: "Escource",
    section: "0B",
    numero: "0141",
  } as unknown as ParcelOut,
});
const snap = (p: Partial<ParcelSnapshot>): ParcelSnapshot => ({
  area_ha: 1,
  tree_count: 100,
  volume_m3: 50,
  increment_m3_yr: 8,
  value: { low: 1000, central: 1500, high: 2000 },
  species_label: "Pin maritime",
  confidence: "elevee",
  ...p,
});
const item = (key: string, s: Partial<ParcelSnapshot> = {}): SavedParcel => ({
  key,
  label: `Parcelle ${key}`,
  place: "Escource (40094)",
  selection: parcel(key),
  estimationId: `e-${key}`,
  params: { species: "pin_maritime" },
  savedAt: "2026-11-21T10:00:00.000Z",
  snapshot: snap(s),
});

describe("Mes parcelles", () => {
  beforeEach(() => usePortfolio.setState({ items: [] }));

  it("additionne les parcelles borne à borne ; confiance la plus faible", () => {
    const t = totalsOf([
      item("a"),
      item("b", { area_ha: 2.5, value: { low: 10, central: 20, high: 30 }, confidence: "moyenne" }),
    ]);
    expect(t.count).toBe(2);
    expect(t.area_ha).toBe(3.5);
    expect(t.tree_count).toBe(200);
    expect(t.increment_m3_yr).toBe(16);
    expect(t.value).toEqual({ low: 1010, central: 1520, high: 2030 });
    expect(t.confidence).toBe("moyenne");
    expect(totalsOf([]).confidence).toBeNull();
  });

  it("clé : IDU pour une parcelle, empreinte stable du contour pour une zone dessinée", () => {
    expect(parcelKey(parcel("400940000B0141"))).toBe("400940000B0141");
    const drawn: Selection = { kind: "drawn", geometry: square };
    const copy: Selection = { kind: "drawn", geometry: structuredClone(square) };
    expect(parcelKey(drawn)).toMatch(/^zone-[0-9a-f]{8}$/);
    expect(parcelKey(copy)).toBe(parcelKey(drawn));
    expect(parcelLabel(parcel("x"))).toEqual({
      label: "Parcelle B 141",
      place: "Escource (40094)",
    });
  });

  it("ajouter la même parcelle remplace son entrée ; retirer", () => {
    const { save, remove } = usePortfolio.getState();
    save(item("a"));
    save(item("b"));
    save(item("a", { tree_count: 7 }));
    let items = usePortfolio.getState().items;
    expect(items.map((x) => x.key)).toEqual(["a", "b"]);
    expect(items[0]!.snapshot.tree_count).toBe(7);
    remove("a");
    items = usePortfolio.getState().items;
    expect(items.map((x) => x.key)).toEqual(["b"]);
  });

  it("CSV : avertissement, une ligne par parcelle, puis le total", () => {
    const items = [item("a"), item("b")];
    const lines = portfolioCsv(items, totalsOf(items)).replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toMatch(/^# Estimation indicative/);
    expect(lines).toHaveLength(5);
    expect(lines[2]).toBe(
      "Parcelle a;Escource (40094);1,0000;Pin maritime;100;50,0;8,0;1000;1500;2000;elevee;2026-11-21",
    );
    expect(lines[4]).toBe("Total;;2,0000;;200;100,0;16,0;2000;3000;4000;elevee;");
  });
});
