"""Dépendances partagées (créées paresseusement, remplaçables dans les tests)."""

from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from redis import Redis
from redis import asyncio as aioredis
from rq import Queue
from sqlalchemy import Engine
from sqlalchemy.orm import Session
from sylva_core.estimation.config import load_species_config
from sylva_core.estimation.schemas import SpeciesConfig
from sylva_db.session import engine_for, session_factory
from sylva_geodata.bdforet import ForestCoverSource, make_bdforet_source
from sylva_geodata.cadastre import CadastreClient, make_cadastre_client
from sylva_geodata.geocoding import GeoplateformeGeocoder
from sylva_geodata.settings import get_geodata_settings

from api.settings import get_settings


def get_engine() -> Engine:
    return engine_for(get_settings().database_url)


def get_session(engine: Annotated[Engine, Depends(get_engine)]) -> Iterator[Session]:
    with session_factory(engine)() as s:
        yield s


@lru_cache
def get_redis() -> Redis:
    return Redis.from_url(get_settings().redis_url)


@lru_cache
def get_async_redis() -> aioredis.Redis:
    return aioredis.Redis.from_url(get_settings().redis_url)


def get_queue() -> Queue:
    return Queue(get_settings().queue_name, connection=get_redis())


def get_species_config() -> SpeciesConfig:
    return load_species_config()


@lru_cache
def get_cadastre() -> CadastreClient:
    return make_cadastre_client(get_geodata_settings())


@lru_cache
def get_bdforet() -> ForestCoverSource:
    return make_bdforet_source(get_geodata_settings())


@lru_cache
def get_geocoder() -> GeoplateformeGeocoder:
    return GeoplateformeGeocoder(get_geodata_settings())
