from typing import Annotated

from fastapi import APIRouter, Depends
from sylva_core.estimation.schemas import SpeciesConfig

from api.deps import get_species_config
from api.settings import Settings, get_settings

router = APIRouter(tags=["configuration"])


@router.get("/config/species", response_model=SpeciesConfig)
def species_config(cfg: Annotated[SpeciesConfig, Depends(get_species_config)]) -> SpeciesConfig:
    """Essences et coefficients par défaut (tous « à calibrer »)."""
    return cfg


@router.get("/config/limits")
def limits(settings: Annotated[Settings, Depends(get_settings)]) -> dict[str, float]:
    return {"max_area_ha": settings.max_area_ha}
