import os

from alembic import context
from sqlalchemy import create_engine
from sylva_db.models import Base

target_metadata = Base.metadata


def include_object(obj, name, type_, reflected, compare_to):
    # Tables de PostGIS / tiger créées par l'extension : hors de notre périmètre.
    return not (type_ == "table" and reflected and compare_to is None)


def run() -> None:
    url = context.config.get_main_option("sqlalchemy.url") or os.environ["DATABASE_URL"]
    engine = create_engine(url)
    with engine.connect() as conn:
        context.configure(
            connection=conn, target_metadata=target_metadata, include_object=include_object
        )
        with context.begin_transaction():
            context.run_migrations()


run()
