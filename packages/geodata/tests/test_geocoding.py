import httpx
from conftest import load_fixture
from sylva_geodata.geocoding import GeoplateformeGeocoder


def test_geocode_municipality(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("geocodage_escource.json"))
    )
    res = GeoplateformeGeocoder(settings, transport).search("Escource")
    assert calls[0].url.params["index"] == "address"
    assert res[0].label == "Escource"
    assert res[0].citycode == "40094"
    assert -2 < res[0].lon < 0 and 43 < res[0].lat < 45
