"""Modèle d'estimation. Code volontairement « à plat » (boucles, pas de numpy) pour rester
ligne à ligne identique à apps/web/src/estimation/model.ts.

Règles de parité :
- arrondi d'un réel positif : floor(x + 0.5), jamais round() (qui diffère entre langages) ;
- tris stables avec départage explicite ;
- sommes dans l'ordre des arbres.
"""

import math

from sylva_core.estimation.schemas import (
    CategoryResult,
    Confidence,
    ConfidenceReason,
    ConfidenceRules,
    EstimationInput,
    EstimationResult,
    Harvest,
    Histogram,
    PerTree,
    PriceCategory,
    PriceRange,
    Range3,
    Species,
    SpeciesConfig,
)

HISTOGRAM_BIN_M = 2.0
H0_TREES_PER_HA = 100

MESSAGES = {
    "feuillus": "Essence feuillue : cimes moins nettes, comptage et diamètres moins fiables.",
    "dense": "Peuplement dense (plus de {n} tiges/ha) : des arbres proches peuvent être confondus.",
    "multistorey": "Hauteurs très hétérogènes : peuplement probablement à plusieurs étages.",
    "few_trees": "Peu d'arbres détectés : indicateurs peu stables.",
    "no_age": "Âge non renseigné : accroissement estimé avec la classe de fertilité par défaut.",
}


def dbh_cm(sp: Species, h: float, crown_d: float) -> float:
    m = sp.dbh
    if m.form == "power":
        return m.a * math.pow(h, m.b) * math.pow(crown_d, m.c)
    return max(0.0, m.a + m.b * h + m.c * crown_d)


def basal_area_m2(d_cm: float) -> float:
    q = d_cm / 100
    return math.pi / 4 * (q * q)


def tree_volume_m3(sp: Species, d_cm: float, h: float) -> float:
    return sp.volume.f * basal_area_m2(d_cm) * h


def category_index(cats: list[PriceCategory], d_cm: float) -> int:
    for i, c in enumerate(cats):
        if c.dbh_min <= d_cm < c.dbh_max:
            return i
    return len(cats) - 1


def height_ratio(age: float, ref_age: float, k: float, p: float) -> float:
    return math.pow((1 - math.exp(-k * age)) / (1 - math.exp(-k * ref_age)), p)


def compute_confidence(
    rules: ConfidenceRules,
    group: str,
    count: int,
    stems_per_ha: float,
    height_cv: float | None,
    has_age: bool,
) -> Confidence:
    reasons: list[ConfidenceReason] = []

    def add(code: str, penalty: int, message: str | None = None) -> None:
        reasons.append(
            ConfidenceReason(code=code, message=message or MESSAGES[code], penalty=penalty)
        )

    if group == "feuillus":
        add("feuillus", rules.feuillus_penalty)
    if stems_per_ha > rules.dense_stems_per_ha:
        n = str(math.trunc(rules.dense_stems_per_ha))
        add("dense", rules.dense_penalty, MESSAGES["dense"].replace("{n}", n))
    if height_cv is not None and height_cv > rules.height_cv_multistorey:
        add("multistorey", rules.multistorey_penalty)
    if count < rules.min_trees:
        add("few_trees", rules.few_trees_penalty)
    if not has_age:
        add("no_age", 0)
    score = rules.start
    for r in reasons:
        score -= r.penalty
    level = "elevee" if score >= 3 else "moyenne" if score == 2 else "faible"
    return Confidence(level=level, score=score, reasons=reasons)


def estimate(inp: EstimationInput, config: SpeciesConfig) -> EstimationResult:
    params = inp.params
    if params.species not in config.species:
        raise ValueError(f"Essence inconnue : {params.species}")
    sp = config.species[params.species]
    area = inp.area_ha
    heights = inp.trees.height
    crowns = inp.trees.crown_diameter_m
    n_all = len(heights)
    if len(crowns) != n_all:
        raise ValueError("Colonnes d'arbres de longueurs différentes")
    regen = inp.trees.regen if inp.trees.regen is not None else [False] * n_all
    if len(regen) != n_all:
        raise ValueError("Colonnes d'arbres de longueurs différentes")

    # Prix effectifs par catégorie
    cats = sp.price_categories
    prices: list[PriceRange] = []
    for c in cats:
        base = c.price
        if params.price_overrides is not None and c.code in params.price_overrides:
            base = params.price_overrides[c.code]
        f = params.price_factor
        prices.append(PriceRange(low=base.low * f, central=base.central * f, high=base.high * f))

    cat_count = [0] * len(cats)
    cat_vol = [0.0] * len(cats)
    per_dbh: list[float] = []
    per_vol: list[float] = []
    per_val: list[float] = []
    per_cat: list[str | None] = []

    count = 0
    sum_h = 0.0
    sum_h2 = 0.0
    sum_d = 0.0
    sum_g = 0.0
    sum_v = 0.0
    max_h = 0.0
    adult_idx: list[int] = []

    for i in range(n_all):
        h = heights[i]
        if regen[i]:
            per_dbh.append(0.0)
            per_vol.append(0.0)
            per_val.append(0.0)
            per_cat.append(None)
            continue
        d = dbh_cm(sp, h, crowns[i])
        v = tree_volume_m3(sp, d, h)
        ci = category_index(cats, d)
        per_dbh.append(d)
        per_vol.append(v)
        per_val.append(v * prices[ci].central)
        per_cat.append(cats[ci].code)
        cat_count[ci] += 1
        cat_vol[ci] += v
        count += 1
        sum_h += h
        sum_h2 += h * h
        sum_d += d
        sum_g += basal_area_m2(d)
        sum_v += v
        max_h = max(max_h, h)
        adult_idx.append(i)

    height_mean = sum_h / count if count > 0 else None
    height_cv = None
    if count > 1 and height_mean is not None and height_mean > 0:
        var = sum_h2 / count - height_mean * height_mean
        height_cv = math.sqrt(max(0.0, var)) / height_mean

    # H0 : moyenne des hauteurs des 100 plus gros arbres (diamètre) à l'hectare.
    h0 = None
    if count > 0:
        n0 = min(count, max(1, math.floor(H0_TREES_PER_HA * area + 0.5)))
        order = sorted(adult_idx, key=lambda j: (-per_dbh[j], -heights[j], j))
        s = 0.0
        for j in order[:n0]:
            s += heights[j]
        h0 = s / n0

    # Fertilité et accroissement
    prod = sp.production
    default_cls = next(c for c in prod.classes if c.code == prod.default_class)
    cls = default_cls
    from_age = False
    if params.age_years is not None and h0 is not None:
        ratio = height_ratio(params.age_years, prod.reference_age, prod.curve.k, prod.curve.p)
        si = h0 / ratio
        best = prod.classes[0]
        for c in prod.classes:
            if abs(c.site_index - si) < abs(best.site_index - si):
                best = c
        cls = best
        from_age = True
    increment_ha = cls.increment_m3_ha_yr if count > 0 else 0.0

    # Valeur par catégorie et totale
    categories: list[CategoryResult] = []
    tot_low = tot_central = tot_high = 0.0
    for k, c in enumerate(cats):
        vol = cat_vol[k]
        val = Range3(
            low=vol * prices[k].low, central=vol * prices[k].central, high=vol * prices[k].high
        )
        tot_low += val.low
        tot_central += val.central
        tot_high += val.high
        categories.append(
            CategoryResult(code=c.code, label=c.label, count=cat_count[k], volume_m3=vol, value=val)
        )
    value = Range3(low=tot_low, central=tot_central, high=tot_high)
    rate = params.harvest_rate

    # Histogramme des hauteurs
    counts = [0] * (math.floor(max_h / HISTOGRAM_BIN_M) + 1 if count > 0 else 0)
    for j in adult_idx:
        counts[math.floor(heights[j] / HISTOGRAM_BIN_M)] += 1

    stems_ha = count / area
    return EstimationResult(
        species=params.species,
        species_label=sp.label,
        group=sp.group,
        calibration_status=config.calibration_status,
        tree_count=count,
        stems_per_ha=stems_ha,
        height_mean_m=height_mean,
        h0_m=h0,
        dbh_mean_cm=sum_d / count if count > 0 else None,
        basal_area_m2_ha=sum_g / area,
        volume_m3=sum_v,
        volume_m3_ha=sum_v / area,
        fertility_class=cls.code if count > 0 else None,
        fertility_label=cls.label if count > 0 else None,
        increment_from_age=from_age,
        increment_m3_ha_yr=increment_ha,
        increment_m3_yr=increment_ha * area,
        value=value,
        value_per_ha=Range3(low=tot_low / area, central=tot_central / area, high=tot_high / area),
        harvest=Harvest(
            rate=rate,
            volume_m3=sum_v * rate,
            value=Range3(low=tot_low * rate, central=tot_central * rate, high=tot_high * rate),
        ),
        categories=categories,
        height_histogram=Histogram(bin_m=HISTOGRAM_BIN_M, counts=counts),
        confidence=compute_confidence(
            config.confidence, sp.group, count, stems_ha, height_cv, params.age_years is not None
        ),
        per_tree=PerTree(dbh_cm=per_dbh, volume_m3=per_vol, value_eur=per_val, category=per_cat),
    )
