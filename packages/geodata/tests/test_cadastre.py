import json

import httpx
import pytest
from conftest import SAMPLE_IDU, SAMPLES, load_fixture
from sylva_geodata.cadastre import (
    ApiCartoCadastre,
    OfflineCadastre,
    normalize_numero,
    normalize_section,
)
from sylva_geodata.http import SourceError


@pytest.mark.parametrize(("raw", "expected"), [("B", "0B"), ("ab", "AB"), (" 0c ", "0C")])
def test_normalize_section(raw, expected):
    assert normalize_section(raw) == expected


@pytest.mark.parametrize(("raw", "expected"), [("141", "0141"), (7, "0007"), ("0126", "0126")])
def test_normalize_numero(raw, expected):
    assert normalize_numero(raw) == expected


@pytest.mark.parametrize("bad", ["", "ABC"])
def test_normalize_section_rejects(bad):
    with pytest.raises(ValueError):
        normalize_section(bad)


def test_search_builds_normalized_query(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json"))
    )
    parcel = ApiCartoCadastre(settings, transport).search("40094", "b", "141")
    assert calls[0].url.params["section"] == "0B"
    assert calls[0].url.params["numero"] == "0141"
    assert parcel is not None
    assert parcel.idu == SAMPLE_IDU
    assert parcel.commune == "Escource"
    assert parcel.geometry["type"] == "MultiPolygon"


def test_search_not_found(settings, recorder):
    transport, _ = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_vide.json"))
    )
    assert ApiCartoCadastre(settings, transport).search("40094", "0B", "9999") is None


def test_at_sends_geojson_point(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json"))
    )
    ApiCartoCadastre(settings, transport).at(-1.0563, 44.1955)
    assert json.loads(calls[0].url.params["geom"]) == {
        "type": "Point",
        "coordinates": [-1.0563, 44.1955],
    }


def test_server_error_raises_source_error(settings, recorder):
    transport, _ = recorder(lambda r: httpx.Response(503, text="indisponible"))
    with pytest.raises(SourceError, match="API Carto"):
        ApiCartoCadastre(settings, transport).search("40094", "0B", "0141")


def test_offline_cadastre():
    client = OfflineCadastre(SAMPLES)
    parcel = client.search("40094", "B", "141")
    assert parcel is not None and parcel.idu == SAMPLE_IDU
    lon, lat = parcel.geometry["coordinates"][0][0][0]
    assert client.at(lon, lat) is not None
    assert client.at(2.35, 48.85) is None


# --- Secours WFS ---
from shapely.geometry import shape as _shape  # noqa: E402
from sylva_geodata.cadastre import FallbackCadastre, GeoplateformeWfsCadastre  # noqa: E402


def _sample_point():
    import json as _json

    g = _json.loads((SAMPLES / SAMPLE_IDU / "parcel.geojson").read_text())["geometry"]
    p = _shape(g).representative_point()
    return p.x, p.y


def test_wfs_at_keeps_only_parcel_covering_point(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("wfs_parcelle_bbox.json"))
    )
    lon, lat = _sample_point()
    p = GeoplateformeWfsCadastre(settings, transport).at(lon, lat)
    assert p is not None and p.idu == SAMPLE_IDU
    assert calls[0].url.params["TYPENAMES"] == "CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle"


def test_wfs_search_uses_normalized_cql(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("wfs_parcelle_bbox.json"))
    )
    GeoplateformeWfsCadastre(settings, transport).search("40094", "b", "141")
    assert "section='0B'" in calls[0].url.params["CQL_FILTER"]
    assert "numero='0141'" in calls[0].url.params["CQL_FILTER"]


def test_fallback_switches_on_primary_failure(settings, recorder, caplog):
    down, _ = recorder(lambda r: httpx.Response(500, text="erreur"))
    wfs, wfs_calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("wfs_parcelle_bbox.json"))
    )
    client = FallbackCadastre(
        ApiCartoCadastre(settings, down), GeoplateformeWfsCadastre(settings, wfs)
    )
    lon, lat = _sample_point()
    with caplog.at_level("WARNING"):
        assert client.at(lon, lat).idu == SAMPLE_IDU
    assert len(wfs_calls) == 1
    assert "bascule sur le WFS" in caplog.text


def test_fallback_not_used_when_primary_answers(settings, recorder):
    ok, _ = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json"))
    )
    wfs, wfs_calls = recorder(lambda r: httpx.Response(500))
    client = FallbackCadastre(
        ApiCartoCadastre(settings, ok), GeoplateformeWfsCadastre(settings, wfs)
    )
    assert client.search("40094", "B", "141").idu == SAMPLE_IDU
    assert wfs_calls == []


def test_fallback_both_down_raises(settings, recorder):
    down, _ = recorder(lambda r: httpx.Response(503))
    client = FallbackCadastre(
        ApiCartoCadastre(settings, down), GeoplateformeWfsCadastre(settings, down)
    )
    with pytest.raises(SourceError, match="secours"):
        client.search("40094", "B", "141")


# --- Nouvel essai sur erreur passagère ---
def test_transient_server_error_is_retried_once(settings, recorder, monkeypatch):
    import sylva_geodata.http as http_mod

    monkeypatch.setattr(http_mod, "RETRY_DELAY_S", 0)
    answers = iter(
        [
            httpx.Response(502, text="<html>Bad gateway</html>"),
            httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json")),
        ]
    )
    transport, calls = recorder(lambda r: next(answers))
    assert ApiCartoCadastre(settings, transport).search("40094", "B", "141").idu == SAMPLE_IDU
    assert len(calls) == 2


def test_non_json_body_is_retried_then_reported(settings, recorder, monkeypatch):
    import sylva_geodata.http as http_mod

    monkeypatch.setattr(http_mod, "RETRY_DELAY_S", 0)
    transport, calls = recorder(lambda r: httpx.Response(200, text="pas du JSON"))
    with pytest.raises(SourceError):
        ApiCartoCadastre(settings, transport).search("40094", "B", "141")
    assert len(calls) == 2


def test_client_error_is_not_retried(settings, recorder):
    transport, calls = recorder(lambda r: httpx.Response(400, text="requête invalide"))
    with pytest.raises(SourceError):
        ApiCartoCadastre(settings, transport).search("40094", "B", "141")
    assert len(calls) == 1
