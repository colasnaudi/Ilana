from fastapi import FastAPI
from sylva_core import APP_VERSION

from api import health


def create_app() -> FastAPI:
    app = FastAPI(
        title="Sylva API",
        version=APP_VERSION,
        description="Estimation indicative de parcelles forestières à partir du LiDAR HD IGN.",
    )
    app.include_router(health.router)
    return app


app = create_app()
