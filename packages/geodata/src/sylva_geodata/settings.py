from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class GeodataSettings(BaseSettings):
    """URL des services. Surchargeables par variables d'environnement (préfixe SYLVA_)."""

    model_config = SettingsConfigDict(env_prefix="SYLVA_", env_file=".env", extra="ignore")

    apicarto_url: str = "https://apicarto.ign.fr/api"
    geopf_wfs_url: str = "https://data.geopf.fr/wfs/ows"
    geopf_wmsr_url: str = "https://data.geopf.fr/wms-r"
    geocodage_url: str = "https://data.geopf.fr/geocodage"
    http_timeout_s: float = 60.0
    download_timeout_s: float = 900.0
    cache_dir: Path = Path("./data/cache")
    samples_dir: Path = Path("./data/samples")
    offline: bool = False


@lru_cache
def get_geodata_settings() -> GeodataSettings:
    return GeodataSettings()
