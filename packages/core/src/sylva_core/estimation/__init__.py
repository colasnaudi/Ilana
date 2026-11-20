"""Modèle d'estimation (pur, sans I/O). Miroir exact de apps/web/src/estimation/ (TypeScript).

Toute modification ici doit être reportée côté TypeScript puis vérifiée par les cas de parité
(shared/estimation-cases/, régénérés avec `python -m sylva_core.estimation.cases`).
"""

from sylva_core.estimation.model import estimate
from sylva_core.estimation.schemas import EstimationInput, EstimationParams, EstimationResult

__all__ = ["EstimationInput", "EstimationParams", "EstimationResult", "estimate"]
