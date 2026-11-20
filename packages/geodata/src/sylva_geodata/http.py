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
