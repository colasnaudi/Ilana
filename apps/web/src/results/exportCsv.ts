import type { EstimationResult } from "../estimation";
import type { ParcelSnapshot, SavedParcel, Totals } from "../portfolio";
import type { TreeBuffer } from "../scene/treeBuffer";

export const CSV_DISCLAIMER =
  "Estimation indicative calculée par Ilana à partir du LiDAR HD IGN et de coefficients à " +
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

const PORTFOLIO_HEADER = [
  "parcelle",
  "commune",
  "surface_ha",
  "essence",
  "arbres",
  "volume_m3",
  "accroissement_m3_an",
  "valeur_basse_eur",
  "valeur_centrale_eur",
  "valeur_haute_eur",
  "confiance",
  "ajoutee_le",
];

/** CSV de « Mes parcelles » : une ligne par parcelle, puis le total. */
export function portfolioCsv(items: SavedParcel[], totals: Totals): string {
  const lines = [`# ${CSV_DISCLAIMER}`, PORTFOLIO_HEADER.join(";")];
  const row = (
    label: string,
    place: string,
    s: Omit<ParcelSnapshot, "species_label" | "confidence">,
    species: string,
    conf: string,
    date: string,
  ) =>
    [
      label,
      place,
      fr(s.area_ha, 4),
      species,
      String(s.tree_count),
      fr(s.volume_m3, 1),
      fr(s.increment_m3_yr, 1),
      fr(s.value.low, 0),
      fr(s.value.central, 0),
      fr(s.value.high, 0),
      conf,
      date,
    ].join(";");
  for (const p of items) {
    lines.push(
      row(
        p.label,
        p.place ?? "",
        p.snapshot,
        p.snapshot.species_label,
        p.snapshot.confidence,
        p.savedAt.slice(0, 10),
      ),
    );
  }
  lines.push(row("Total", "", totals, "", totals.confidence ?? "", ""));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
