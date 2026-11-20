/**
 * Modèle d'estimation : miroir ligne à ligne de packages/core/src/sylva_core/estimation/model.py.
 * Toute modification doit être faite des deux côtés ; les cas de shared/estimation-cases/
 * vérifient la parité (tests/parity.test.ts).
 *
 * Règles de parité : arrondi floor(x + 0.5), tris avec départage explicite, sommes dans
 * l'ordre des arbres, carrés écrits q * q.
 */
import type {
  CategoryResult,
  Confidence,
  ConfidenceReason,
  ConfidenceRules,
  EstimationInput,
  EstimationResult,
  PriceCategory,
  PriceRange,
  Species,
  SpeciesConfig,
} from "./types";

export const HISTOGRAM_BIN_M = 2.0;
export const H0_TREES_PER_HA = 100;

export const MESSAGES: Record<string, string> = {
  feuillus: "Essence feuillue : cimes moins nettes, comptage et diamètres moins fiables.",
  dense: "Peuplement dense (plus de {n} tiges/ha) : des arbres proches peuvent être confondus.",
  multistorey: "Hauteurs très hétérogènes : peuplement probablement à plusieurs étages.",
  few_trees: "Peu d'arbres détectés : indicateurs peu stables.",
  no_age: "Âge non renseigné : accroissement estimé avec la classe de fertilité par défaut.",
};

export function dbhCm(sp: Species, h: number, crownD: number): number {
  const m = sp.dbh;
  if (m.form === "power") {
    return m.a * Math.pow(h, m.b) * Math.pow(crownD, m.c);
  }
  return Math.max(0.0, m.a + m.b * h + m.c * crownD);
}

export function basalAreaM2(dCm: number): number {
  const q = dCm / 100;
  return (Math.PI / 4) * (q * q);
}

export function treeVolumeM3(sp: Species, dCm: number, h: number): number {
  return sp.volume.f * basalAreaM2(dCm) * h;
}

export function categoryIndex(cats: PriceCategory[], dCm: number): number {
  for (let i = 0; i < cats.length; i++) {
    const c = cats[i]!;
    if (c.dbh_min <= dCm && dCm < c.dbh_max) return i;
  }
  return cats.length - 1;
}

export function heightRatio(age: number, refAge: number, k: number, p: number): number {
  return Math.pow((1 - Math.exp(-k * age)) / (1 - Math.exp(-k * refAge)), p);
}

export function computeConfidence(
  rules: ConfidenceRules,
  group: string,
  count: number,
  stemsPerHa: number,
  heightCv: number | null,
  hasAge: boolean,
): Confidence {
  const reasons: ConfidenceReason[] = [];
  const add = (code: string, penalty: number, message?: string) =>
    reasons.push({ code, message: message ?? MESSAGES[code]!, penalty });

  if (group === "feuillus") add("feuillus", rules.feuillus_penalty);
  if (stemsPerHa > rules.dense_stems_per_ha) {
    const n = String(Math.trunc(rules.dense_stems_per_ha));
    add("dense", rules.dense_penalty, MESSAGES.dense!.replace("{n}", n));
  }
  if (heightCv !== null && heightCv > rules.height_cv_multistorey) {
    add("multistorey", rules.multistorey_penalty);
  }
  if (count < rules.min_trees) add("few_trees", rules.few_trees_penalty);
  if (!hasAge) add("no_age", 0);

  let score = rules.start;
  for (const r of reasons) score -= r.penalty;
  const level = score >= 3 ? "elevee" : score === 2 ? "moyenne" : "faible";
  return { level, score, reasons };
}

export function estimate(inp: EstimationInput, config: SpeciesConfig): EstimationResult {
  const params = inp.params;
  const sp = config.species[params.species];
  if (!sp) throw new Error(`Essence inconnue : ${params.species}`);
  const area = inp.area_ha;
  const heights = inp.trees.height;
  const crowns = inp.trees.crown_diameter_m;
  const nAll = heights.length;
  if (crowns.length !== nAll) throw new Error("Colonnes d'arbres de longueurs différentes");
  const regen = inp.trees.regen ?? null;
  if (regen !== null && regen.length !== nAll) {
    throw new Error("Colonnes d'arbres de longueurs différentes");
  }
  const priceFactor = params.price_factor ?? 1.0;
  const rate = params.harvest_rate ?? 0.0;
  const age = params.age_years ?? null;

  // Prix effectifs par catégorie
  const cats = sp.price_categories;
  const prices: PriceRange[] = cats.map((c) => {
    const base = params.price_overrides?.[c.code] ?? c.price;
    return {
      low: base.low * priceFactor,
      central: base.central * priceFactor,
      high: base.high * priceFactor,
    };
  });

  const catCount = cats.map(() => 0);
  const catVol = cats.map(() => 0.0);
  const perDbh: number[] = [];
  const perVol: number[] = [];
  const perVal: number[] = [];
  const perCat: (string | null)[] = [];

  let count = 0;
  let sumH = 0.0;
  let sumH2 = 0.0;
  let sumD = 0.0;
  let sumG = 0.0;
  let sumV = 0.0;
  let maxH = 0.0;
  const adultIdx: number[] = [];

  for (let i = 0; i < nAll; i++) {
    const h = heights[i]!;
    if (regen !== null && regen[i]) {
      perDbh.push(0.0);
      perVol.push(0.0);
      perVal.push(0.0);
      perCat.push(null);
      continue;
    }
    const d = dbhCm(sp, h, crowns[i]!);
    const v = treeVolumeM3(sp, d, h);
    const ci = categoryIndex(cats, d);
    perDbh.push(d);
    perVol.push(v);
    perVal.push(v * prices[ci]!.central);
    perCat.push(cats[ci]!.code);
    catCount[ci]! += 1;
    catVol[ci]! += v;
    count += 1;
    sumH += h;
    sumH2 += h * h;
    sumD += d;
    sumG += basalAreaM2(d);
    sumV += v;
    maxH = Math.max(maxH, h);
    adultIdx.push(i);
  }

  const heightMean = count > 0 ? sumH / count : null;
  let heightCv: number | null = null;
  if (count > 1 && heightMean !== null && heightMean > 0) {
    const variance = sumH2 / count - heightMean * heightMean;
    heightCv = Math.sqrt(Math.max(0.0, variance)) / heightMean;
  }

  // H0 : moyenne des hauteurs des 100 plus gros arbres (diamètre) à l'hectare.
  let h0: number | null = null;
  if (count > 0) {
    const n0 = Math.min(count, Math.max(1, Math.floor(H0_TREES_PER_HA * area + 0.5)));
    const order = [...adultIdx].sort(
      (a, b) => perDbh[b]! - perDbh[a]! || heights[b]! - heights[a]! || a - b,
    );
    let s = 0.0;
    for (const j of order.slice(0, n0)) s += heights[j]!;
    h0 = s / n0;
  }

  // Fertilité et accroissement
  const prod = sp.production;
  const defaultCls = prod.classes.find((c) => c.code === prod.default_class)!;
  let cls = defaultCls;
  let fromAge = false;
  if (age !== null && h0 !== null) {
    const ratio = heightRatio(age, prod.reference_age, prod.curve.k, prod.curve.p);
    const si = h0 / ratio;
    let best = prod.classes[0]!;
    for (const c of prod.classes) {
      if (Math.abs(c.site_index - si) < Math.abs(best.site_index - si)) best = c;
    }
    cls = best;
    fromAge = true;
  }
  const incrementHa = count > 0 ? cls.increment_m3_ha_yr : 0.0;

  // Valeur par catégorie et totale
  const categories: CategoryResult[] = [];
  let totLow = 0.0;
  let totCentral = 0.0;
  let totHigh = 0.0;
  cats.forEach((c, k) => {
    const vol = catVol[k]!;
    const p = prices[k]!;
    const value = { low: vol * p.low, central: vol * p.central, high: vol * p.high };
    totLow += value.low;
    totCentral += value.central;
    totHigh += value.high;
    categories.push({ code: c.code, label: c.label, count: catCount[k]!, volume_m3: vol, value });
  });

  // Histogramme des hauteurs
  const counts: number[] = new Array(count > 0 ? Math.floor(maxH / HISTOGRAM_BIN_M) + 1 : 0).fill(
    0,
  );
  for (const j of adultIdx) counts[Math.floor(heights[j]! / HISTOGRAM_BIN_M)]! += 1;

  const stemsHa = count / area;
  return {
    species: params.species,
    species_label: sp.label,
    group: sp.group,
    calibration_status: config.calibration_status,
    tree_count: count,
    stems_per_ha: stemsHa,
    height_mean_m: heightMean,
    h0_m: h0,
    dbh_mean_cm: count > 0 ? sumD / count : null,
    basal_area_m2_ha: sumG / area,
    volume_m3: sumV,
    volume_m3_ha: sumV / area,
    fertility_class: count > 0 ? cls.code : null,
    fertility_label: count > 0 ? cls.label : null,
    increment_from_age: fromAge,
    increment_m3_ha_yr: incrementHa,
    increment_m3_yr: incrementHa * area,
    value: { low: totLow, central: totCentral, high: totHigh },
    value_per_ha: { low: totLow / area, central: totCentral / area, high: totHigh / area },
    harvest: {
      rate,
      volume_m3: sumV * rate,
      value: { low: totLow * rate, central: totCentral * rate, high: totHigh * rate },
    },
    categories,
    height_histogram: { bin_m: HISTOGRAM_BIN_M, counts },
    confidence: computeConfidence(
      config.confidence,
      sp.group,
      count,
      stemsHa,
      heightCv,
      age !== null,
    ),
    per_tree: { dbh_cm: perDbh, volume_m3: perVol, value_eur: perVal, category: perCat },
  };
}
