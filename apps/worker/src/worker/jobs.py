"""Fonctions exécutées par RQ. Elles doivent être importables par chemin (worker.jobs.xxx)."""

import platform

from sylva_core import PIPELINE_VERSION


def ping() -> dict[str, str]:
    """Job de diagnostic : prouve qu'un worker consomme la file."""
    return {"pong": "ok", "pipeline_version": PIPELINE_VERSION, "host": platform.node()}
