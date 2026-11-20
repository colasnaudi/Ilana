import type { EstimationResult } from "../estimation";
import type { TreeBuffer } from "../scene/treeBuffer";

export const CSV_DISCLAIMER =
  "Estimation indicative calculée par Sylva à partir du LiDAR HD IGN et de coefficients à " +
  "calibrer ; ne remplace pas une expertise forestière.";

/** Nombre au format français (virgule décimale), sans séparateur de milliers. */
const fr = (v: number, digits: number) => v.toFixed(digits).replace(".", ",");

const HEADER = [
  "numero",
  "x_lambert93",
  "y_lambert93",
  "altitude_sol_m",
  "hauteur_m",
  "largeur_houppier_m",
  "regeneration",
  "diametre_estime_cm",
  "volume_m3",
  "categorie",
  "valeur_centrale_eur",
];

/**
 * CSV des arbres pour un tableur français : séparateur « ; », virgule décimale, BOM UTF-8
 * (accents corrects dans Excel). Première ligne : l'avertissement, comme dans tout export.
 */
export function treesCsv(buf: TreeBuffer, result: EstimationResult | null): string {
  const v = buf.view();
  const lines = [`# ${CSV_DISCLAIMER}`, HEADER.join(";")];
  for (let i = 0; i < v.id.length; i++) {
    const regen = v.regen[i] === 1;
    const p = result?.per_tree;
    lines.push(
      [
        String(v.id[i]! + 1),
        fr(v.x[i]! + buf.originX, 2),
        fr(v.y[i]! + buf.originY, 2),
        fr(v.zGround[i]!, 2),
        fr(v.height[i]!, 2),
        fr(v.crown[i]!, 2),
        regen ? "oui" : "non",
        p && !regen ? fr(p.dbh_cm[i]!, 1) : "",
        p && !regen ? fr(p.volume_m3[i]!, 3) : "",
        (p && p.category[i]) ?? "",
        p && !regen ? fr(p.value_eur[i]!, 2) : "",
      ].join(";"),
    );
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
