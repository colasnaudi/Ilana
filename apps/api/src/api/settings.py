from functools import lru_cache
from pathlib import Path

import yaml
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://sylva:sylva@localhost:5433/sylva"
    redis_url: str = "redis://localhost:6379/0"
    queue_name: str = "sylva"
    job_timeout_s: int = 3600
    # Un run en file ou en cours sans mise à jour depuis ce délai est considéré comme perdu
    # (worker arrêté) : il n'est plus réutilisé par le cache.
    stale_run_s: int = 1800
    limits_path: Path = REPO / "shared" / "config" / "limits.yaml"
    trees_ws_batch: int = 2000

    @property
    def max_area_ha(self) -> float:
        return float(yaml.safe_load(self.limits_path.read_text())["max_area_ha"])


@lru_cache
def get_settings() -> Settings:
    return Settings()
