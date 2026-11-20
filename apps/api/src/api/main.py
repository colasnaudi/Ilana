from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sylva_core import APP_VERSION

from api import health, routes_config, routes_estimations, routes_parcels


def create_app() -> FastAPI:
    app = FastAPI(
        title="Sylva API",
        version=APP_VERSION,
        description=(
            "Estimation indicative de parcelles forestières à partir du LiDAR HD IGN. "
            "Erreurs : `{detail: {code, message}}`."
        ),
    )
    app.include_router(health.router)
    app.include_router(routes_parcels.router)
    app.include_router(routes_estimations.router)
    app.include_router(routes_config.router)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "code": "invalid_request",
                    "message": "Requête invalide.",
                    "errors": [
                        {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
                        for e in exc.errors()
                    ],
                }
            },
        )

    return app


app = create_app()
