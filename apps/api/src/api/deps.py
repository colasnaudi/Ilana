"""Connexions partagées (créées paresseusement, remplaçables dans les tests)."""

from functools import lru_cache

from redis import Redis
from sqlalchemy import Engine, create_engine

from api.settings import get_settings


@lru_cache
def get_engine() -> Engine:
    return create_engine(get_settings().database_url, pool_pre_ping=True)


@lru_cache
def get_redis() -> Redis:
    return Redis.from_url(get_settings().redis_url)
