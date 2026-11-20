"""Génère les cas de parité Python/TypeScript dans shared/estimation-cases/.

    uv run python -m sylva_core.estimation.cases

Chaque cas contient l'entrée, d'éventuelles essences supplémentaires (pour couvrir toutes les
formes de modèle) et la sortie attendue calculée par l'implémentation Python. Les tests TypeScript
recalculent chaque cas et comparent (tolérance relative 1e-9).
"""

import json
import random

from sylva_core.estimation.config import default_species_path, load_species_config
from sylva_core.estimation.model import estimate
from sylva_core.estimation.schemas import EstimationInput, Species, SpeciesConfig

CASES_DIR = default_species_path().parents[1] / "estimation-cases"

LINEAR_SPECIES = {
    "test_lineaire": {
        "label": "Essence de test (diamètre linéaire)",
        "group": "resineux",
        "dbh": {"form": "linear", "a": -2.0, "b": 1.2, "c": 2.5},
        "volume": {"method": "form_factor", "f": 0.5},
        "production": {
            "reference_age": 30,
            "curve": {"k": 0.05, "p": 1.0},
            "classes": [
                {"code": 1, "label": "A", "site_index": 20, "increment_m3_ha_yr": 10},
                {"code": 2, "label": "B", "site_index": 15, "increment_m3_ha_yr": 6},
            ],
            "default_class": 2,
        },
        "price_categories": [
            {
                "code": "P",
                "label": "Petit",
                "dbh_min": 0,
                "dbh_max": 15,
                "price": {"low": 1, "central": 2, "high": 3},
            },
            {
                "code": "G",
                "label": "Gros",
                "dbh_min": 15,
                "dbh_max": 999,
                "price": {"low": 10, "central": 20, "high": 30},
            },
        ],
    }
}


def with_extra(config: SpeciesConfig, extra: dict) -> SpeciesConfig:
    if not extra:
        return config
    species = dict(config.species)
    species.update({k: Species.model_validate(v) for k, v in extra.items()})
    return config.model_copy(update={"species": species})


def _random_trees(seed: int, n: int, h: tuple[float, float], cd: tuple[float, float]) -> dict:
    rng = random.Random(seed)
    heights = [round(rng.uniform(*h), 2) for _ in range(n)]
    return {
        "height": heights,
        "crown_diameter_m": [round(rng.uniform(*cd), 2) for _ in range(n)],
        "regen": [x < 5 for x in heights],
    }


def build_cases() -> list[dict]:
    real = json.loads((CASES_DIR / "data" / "escource_trees.json").read_text())
    real_trees = {k: real[k] for k in ("height", "crown_diameter_m", "regen")}
    area = real["area_ha"]
    cases = [
        (
            "escource_defaut",
            "Arbres réels d'Escource, pin maritime, paramètres par défaut",
            {"trees": real_trees, "area_ha": area, "params": {"species": "pin_maritime"}},
            {},
        ),
        (
            "escource_age_prix",
            "Escource avec âge, prélèvement, facteur et surcharge de prix",
            {
                "trees": real_trees,
                "area_ha": area,
                "params": {
                    "species": "pin_maritime",
                    "age_years": 30,
                    "harvest_rate": 0.35,
                    "price_factor": 1.2,
                    "price_overrides": {"BM": {"low": 25, "central": 40, "high": 60}},
                },
            },
            {},
        ),
        (
            "escource_comme_chene",
            "Mêmes arbres traités comme du chêne (groupe feuillus)",
            {"trees": real_trees, "area_ha": area, "params": {"species": "chene", "age_years": 80}},
            {},
        ),
        (
            "dense_heterogene",
            "600 tiges sur 0,4 ha, hauteurs 2-30 m : dense et multi-étages",
            {
                "trees": _random_trees(1, 600, (2, 30), (1, 7)),
                "area_ha": 0.4,
                "params": {"species": "douglas", "age_years": 25, "harvest_rate": 1},
            },
            {},
        ),
        (
            "petit_echantillon",
            "Quelques arbres, régénération, surface minuscule",
            {
                "trees": {
                    "height": [4.0, 12.5, 18.25, 3.1, 25.0],
                    "crown_diameter_m": [1.0, 3.0, 4.5, 0.8, 6.0],
                    "regen": [True, False, False, True, False],
                },
                "area_ha": 0.004,
                "params": {"species": "pin_maritime", "age_years": 15},
            },
            {},
        ),
        (
            "egalites_diametre",
            "Diamètres égaux (25,6 cm) : départage de H0 par la hauteur puis par l'ordre",
            {
                "trees": {
                    "height": [8.0, 16.0, 8.0, 16.0, 30.0],
                    "crown_diameter_m": [16.0, 4.0, 16.0, 4.0, 0.25],
                },
                "area_ha": 0.02,
                "params": {"species": "pin_maritime"},
            },
            {},
        ),
        (
            "vide",
            "Aucun arbre",
            {
                "trees": {"height": [], "crown_diameter_m": []},
                "area_ha": 1.5,
                "params": {"species": "hetre"},
            },
            {},
        ),
        (
            "modele_lineaire",
            "Forme de diamètre linéaire, plafonnée à 0",
            {
                "trees": _random_trees(2, 80, (1, 22), (0.2, 5)),
                "area_ha": 0.25,
                "params": {"species": "test_lineaire", "age_years": 30, "harvest_rate": 0.5},
            },
            LINEAR_SPECIES,
        ),
    ]
    config = load_species_config()
    out = []
    for name, desc, inp, extra in cases:
        result = estimate(EstimationInput.model_validate(inp), with_extra(config, extra))
        out.append(
            {
                "name": name,
                "description": desc,
                "input": inp,
                "extra_species": extra,
                "expected": result.model_dump(mode="json"),
            }
        )
    return out


def main() -> None:
    for case in build_cases():
        (CASES_DIR / f"{case['name']}.json").write_text(json.dumps(case, ensure_ascii=False))
        print("écrit", case["name"])


if __name__ == "__main__":
    main()
