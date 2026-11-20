from fastapi import HTTPException


def api_error(status: int, code: str, message: str) -> HTTPException:
    """Erreur HTTP au format {detail: {code, message}} : code stable + message en français."""
    return HTTPException(status_code=status, detail={"code": code, "message": message})
