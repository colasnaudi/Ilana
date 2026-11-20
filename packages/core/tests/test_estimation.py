import itertools
import json
import math

import pytest
from sylva_core.estimation import EstimationInput, estimate
from sylva_core.estimation.cases import CASES_DIR, build_cases
from sylva_core.estimation.config import load_species_config, species_for_bdforet

CONFIG = load_species_config()


def run(heights, crowns, area=1.0, regen=None, **params):
    params.setdefault("species", "pin_maritime")
    return estimate(
        EstimationInput.model_validate(
            {
                "trees": {"height": heights, "crown_diameter_m": crowns, "regen": regen},
                "area_ha": area,
                "params": params,
            }
        ),
        CONFIG,
    )


def test_single_tree_by_hand():
    # Pin maritime : d = 0,8 · 16 · √4 = 25,6 cm ; g = π/4 · 0,256² ; v = 0,45 · g · 16.
    r = run([16.0], [4.0])
    d = 25.6
    v = 0.45 * math.pi / 4 * 0.256**2 * 16
    assert r.per_tree.dbh_cm[0] == pytest.approx(d)
    assert r.volume_m3 == pytest.approx(v)
    assert r.per_tree.category[0] == "PBO"  # 20 ≤ d < 30
    assert r.value.central == pytest.approx(v * 28)
    assert r.value.low == pytest.approx(v * 20) and r.value.high == pytest.approx(v * 35)
    assert r.basal_area_m2_ha == pytest.approx(math.pi / 4 * 0.256**2)


def test_regen_trees_are_excluded():
    r = run([3.0, 16.0], [1.0, 4.0], regen=[True, False])
    assert r.tree_count == 1
    assert r.per_tree.volume_m3[0] == 0 and r.per_tree.category[0] is None


def test_h0_uses_100_largest_trees_per_ha():
    # 0,02 ha → 2 arbres dominants : les deux plus gros diamètres, pas les deux plus hauts.
    heights = [20.0, 18.0, 10.0, 22.0]
    crowns = [6.0, 7.0, 2.0, 1.0]  # le plus haut (22 m) a un petit houppier → petit diamètre
    r = run(heights, crowns, area=0.02)
    dbh = r.per_tree.dbh_cm
    top2 = sorted(range(4), key=lambda i: -dbh[i])[:2]
    assert r.h0_m == pytest.approx(sum(heights[i] for i in top2) / 2)


def test_fertility_class_from_age():
    # À l'âge de référence (40 ans), SI = H0 : H0 = 24 m → classe 2.
    r = run([24.0] * 10, [5.0] * 10, area=0.1, age_years=40)
    assert r.increment_from_age and r.fertility_class == 2
    assert r.increment_m3_ha_yr == 11
    assert r.increment_m3_yr == pytest.approx(1.1)
    # Sans âge : classe par défaut, signalée.
    r2 = run([24.0] * 10, [5.0] * 10, area=0.1)
    assert not r2.increment_from_age
    assert "no_age" in [x.code for x in r2.confidence.reasons]


def test_prices_factor_override_and_harvest():
    base = run([16.0], [4.0])
    r = run(
        [16.0],
        [4.0],
        price_factor=2,
        harvest_rate=0.25,
        price_overrides={"PBO": {"low": 1, "central": 2, "high": 3}},
    )
    assert r.value.central == pytest.approx(base.volume_m3 * 2 * 2)
    assert r.harvest.volume_m3 == pytest.approx(base.volume_m3 * 0.25)
    assert r.harvest.value.high == pytest.approx(base.volume_m3 * 3 * 2 * 0.25)


def test_empty_stand():
    r = run([], [], area=2)
    assert r.tree_count == 0 and r.h0_m is None and r.volume_m3 == 0
    assert r.value.central == 0 and r.height_histogram.counts == []


def test_confidence_levels():
    regular = run([16.0 + (i % 3) * 0.5 for i in range(500)], [4.0] * 500, area=1.0)
    assert regular.confidence.level == "elevee"
    dense_hardwood = run([15.0] * 1500, [3.0] * 1500, area=1.0, species="chene")
    assert dense_hardwood.confidence.level == "faible"


def test_histogram_bins():
    r = run([5.0, 5.9, 6.0, 17.99], [2.0] * 4)
    assert r.height_histogram.counts[2] == 2  # [4, 6[
    assert r.height_histogram.counts[3] == 1  # [6, 8[
    assert r.height_histogram.counts[8] == 1  # [16, 18[
    assert sum(r.height_histogram.counts) == 4


def test_unknown_species_rejected():
    with pytest.raises(ValueError):
        run([10.0], [2.0], species="baobab")


def test_config_consistency():
    assert CONFIG.calibration_status == "a_calibrer"
    for code, sp in CONFIG.species.items():
        codes = [c.code for c in sp.production.classes]
        assert sp.production.default_class in codes, code
        cats = sp.price_categories
        assert cats[0].dbh_min == 0
        for a, b in itertools.pairwise(cats):
            assert a.dbh_max == b.dbh_min, code  # catégories contiguës
        for c in cats:
            assert c.price.low <= c.price.central <= c.price.high, (code, c.code)
    assert CONFIG.default_species in CONFIG.species


def test_bdforet_mapping():
    assert species_for_bdforet(CONFIG, "Pin maritime") == "pin_maritime"
    assert species_for_bdforet(CONFIG, "Chênes décidus") == "chene"
    assert species_for_bdforet(CONFIG, "Mixte") is None
    assert species_for_bdforet(CONFIG, None) is None


def test_parity_cases_are_up_to_date():
    """Les cas partagés doivent correspondre au code Python et à la config actuels.
    En cas d'échec : `uv run python -m sylva_core.estimation.cases` puis relancer les tests TS."""
    for case in build_cases():
        stored = json.loads((CASES_DIR / f"{case['name']}.json").read_text())
        assert stored["expected"] == case["expected"], case["name"]
