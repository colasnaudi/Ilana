import time

import httpx

USER_AGENT = "Sylva/0.1 (estimation forestiere; +https://github.com/)"


def make_client(timeout: float, transport: httpx.BaseTransport | None = None) -> httpx.Client:
    """Client HTTP commun : User-Agent générique, redirections suivies, réessais de connexion."""
    return httpx.Client(
        timeout=timeout,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
        transport=transport or httpx.HTTPTransport(retries=3),
    )


class SourceError(RuntimeError):
    """Une source de données externe a répondu de façon inattendue ou n'a pas répondu."""


RETRY_DELAY_S = 0.5


def get_json(client: httpx.Client, url: str, params: dict, retries: int = 1) -> dict:
    """GET + JSON, avec un nouvel essai après une erreur serveur (5xx) ou une réponse non JSON.

    Les services IGN renvoient de temps à autre une erreur passagère (constaté sur API Carto et
    sur le WFS BD Forêt, cf. docs/data-sources.md) ; un second essai suffit en général. Les
    erreurs client (4xx) ne sont pas réessayées. Lève httpx.HTTPError ou ValueError.
    """
    for attempt in range(retries + 1):
        try:
            r = client.get(url, params=params)
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPStatusError, ValueError) as exc:
            server_side = (
                not isinstance(exc, httpx.HTTPStatusError) or exc.response.status_code >= 500
            )
            if attempt == retries or not server_side:
                raise
            time.sleep(RETRY_DELAY_S)
    raise AssertionError("inaccessible")
