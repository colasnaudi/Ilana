import { describe, expect, it } from "vitest";
import { TreeBuffer } from "../scene/treeBuffer";
import { CSV_DISCLAIMER, treesCsv } from "./exportCsv";
import { niceTicks } from "./scale";

describe("niceTicks", () => {
  it.each([
    [312, [0, 100, 200, 300, 400]],
    [7, [0, 2, 4, 6, 8]],
    [1, [0, 0.5, 1]],
    [0, [0]],
  ])("max %s", (max, ticks) => {
    expect(niceTicks(max as number)).toEqual(ticks);
  });
});

describe("treesCsv", () => {
  const buf = new TreeBuffer();
  buf.reset(376000, 6352000);
  buf.append({
    id: [0, 1],
    x: [376012.34, 376020],
    y: [6352005.5, 6352010],
    z_ground: [49.01, 49.2],
    height: [16.25, 3.5],
    crown_area_m2: [10, 2],
    crown_diameter_m: [4.1, 1.2],
    regen: [false, true],
  });
  const result = {
    per_tree: {
      dbh_cm: [25.61, 0],
      volume_m3: [0.3712, 0],
      value_eur: [10.39, 0],
      category: ["PBO", null],
    },
  } as never;

  it("produit un CSV pour tableur français, avertissement en tête", () => {
    const csv = treesCsv(buf, result);
    expect(csv.startsWith("﻿# " + CSV_DISCLAIMER)).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe(
      "numero;x_lambert93;y_lambert93;altitude_sol_m;hauteur_m;largeur_houppier_m;regeneration;diametre_estime_cm;volume_m3;categorie;valeur_centrale_eur",
    );
    expect(lines[2]).toBe("1;376012,34;6352005,50;49,01;16,25;4,10;non;25,6;0,371;PBO;10,39");
    // Régénération : pas de diamètre, volume ni valeur
    expect(lines[3]).toBe("2;376020,00;6352010,00;49,20;3,50;1,20;oui;;;;");
  });

  it("fonctionne avant le calcul du modèle", () => {
    expect(treesCsv(buf, null).trim().split("\r\n")[2]).toBe(
      "1;376012,34;6352005,50;49,01;16,25;4,10;non;;;;",
    );
  });
});
