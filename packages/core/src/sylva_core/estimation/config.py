"""Chargement de la configuration des essences (I/O, séparé du modèle pur)."""

import os
from functools import lru_cache
from pathlib import Path

import yaml

from sylva_core.estimation.schemas import Species, SpeciesConfig


def default_species_path() -> Path:
    env = os.environ.get("SYLVA_SPECIES_CONFIG")
    if env:
        return Path(env)
    # packages/core/src/sylva_core/estimation/config.py → racine du dépôt
    return Path(__file__).resolve().parents[5] / "shared" / "config" / "species.yaml"


@lru_cache
def load_species_config(path: Path | None = None) -> SpeciesConfig:
    return SpeciesConfig.model_validate(
        yaml.safe_load((path or default_species_path()).read_text())
    )


def species_for_bdforet(config: SpeciesConfig, essence: str | None) -> str | None:
    """Code d'essence Sylva correspondant à une valeur « essence » de la BD Forêt V2."""
    if not essence:
        return None
    for code, sp in config.species.items():
        if essence in sp.bdforet_essences:
            return code
    return None


def species_group(config: SpeciesConfig, code: str | None) -> str:
    sp: Species = config.species[code or config.default_species]
    return sp.group
