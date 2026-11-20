from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://sylva:sylva@localhost:5432/sylva"
    redis_url: str = "redis://localhost:6379/0"
    sylva_cache_dir: str = "./data/cache"
    sylva_offline: bool = False
    queue_name: str = "sylva"


@lru_cache
def get_settings() -> Settings:
    return Settings()
