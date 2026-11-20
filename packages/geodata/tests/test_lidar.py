import httpx
import pytest
from conftest import SAMPLE_IDU, SAMPLES, load_fixture
from shapely.geometry import box
from sylva_geodata.http import SourceError
from sylva_geodata.lidar import (
    GeoplateformeLidar,
    LidarTile,
    OfflineLidar,
    snap_bounds,
    split_bounds,
    tile_from_properties,
)


def test_tile_from_properties_uses_northwest_corner():
    t = tile_from_properties({"coordonnees_nw": "0376-6353", "url_npl": "https://x/y/f.copc.laz"})
    assert t.name == "LHD_FXX_0376_6353"
    assert t.bounds == (376000, 6352000, 377000, 6353000)
    assert t.filename == "f.copc.laz"


def test_snap_bounds_on_ign_grid():
    # Bords de pixels IGN à x.25 / x.75 (centres sur les multiples de 0,5 m).
    assert snap_bounds((376000.0, 6352000.1, 376010.3, 6352010.0)) == (
        375999.75,
        6351999.75,
        376010.75,
        6352010.25,
    )


def test_split_bounds_covers_area():
    blocks = split_bounds((0, 0, 2500, 1200), block=1000)
    assert len(blocks) == 6
    assert sum((b[2] - b[0]) * (b[3] - b[1]) for b in blocks) == 2500 * 1200


def test_tiles_for_filters_tiles_not_touching_geometry(settings, recorder):
    # La réponse enregistrée contient 4 dalles autour du coin (377000, 6353000).
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("wfs_lidar_index_4dalles.json"))
    )
    src = GeoplateformeLidar(settings, transport)
    tiles = src.tiles_for(box(376900, 6352900, 376950, 6352950))
    assert [t.name for t in tiles] == ["LHD_FXX_0376_6353"]
    assert "EPSG::2154" in calls[0].url.params["BBOX"]
    all4 = src.tiles_for(box(376990, 6352990, 377010, 6353010))
    assert len(all4) == 4


def _tile(url="https://data.geopf.fr/telechargement/x/LHD_TEST.copc.laz"):
    return LidarTile(name="LHD_TEST", x_min=0, y_max=1000, laz_url=url)


def test_laz_download_is_cached(settings, recorder):
    payload = b"LASF" + b"\0" * 1000
    transport, calls = recorder(lambda r: httpx.Response(200, content=payload))
    src = GeoplateformeLidar(settings, transport)
    p1 = src.laz_path(_tile())
    p2 = src.laz_path(_tile())
    assert p1 == p2 and p1.read_bytes() == payload
    assert len(calls) == 1
    assert not list(p1.parent.glob("*.part"))


def test_laz_download_incomplete_is_rejected(settings, recorder):
    transport, _ = recorder(
        lambda r: httpx.Response(200, content=b"abc", headers={"content-length": "10"})
    )
    with pytest.raises((SourceError, httpx.HTTPError)):
        GeoplateformeLidar(settings, transport).laz_path(_tile())
    assert not (settings.cache_dir / "lidar" / "LHD_TEST.copc.laz").exists()
    assert not list((settings.cache_dir / "lidar").glob("*.part"))  # pas de reliquat


def test_raster_service_exception_raises(settings, recorder):
    xml = '<ServiceExceptionReport><ServiceException code="InvalidParameterValue"/>'
    transport, _ = recorder(
        lambda r: httpx.Response(200, text=xml, headers={"content-type": "text/xml"})
    )
    with pytest.raises(SourceError, match="mnh"):
        GeoplateformeLidar(settings, transport).raster_paths("mnh", (0, 0, 10, 10))


def test_raster_request_uses_snapped_blocks(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, content=b"II*\0", headers={"content-type": "image/geotiff"})
    )
    paths = GeoplateformeLidar(settings, transport).raster_paths("mnt", (0, 0, 1500, 100))
    assert len(paths) == 2
    assert calls[0].url.params["WIDTH"] == "2000"
    assert calls[0].url.params["LAYERS"].startswith("IGNF_LIDAR-HD_MNT")


def test_offline_lidar_serves_sample():
    src = OfflineLidar(SAMPLES)
    inside = box(376200, 6352400, 376300, 6352500)
    tiles = src.tiles_for(inside)
    assert len(tiles) == 1
    assert src.laz_path(tiles[0]).name == "cloud.laz"
    assert src.laz_path(tiles[0]).exists()
    assert src.raster_paths("mnh", inside.bounds)[0].parent.name == SAMPLE_IDU
    assert src.tiles_for(box(0, 0, 10, 10)) == []


def test_laz_download_reports_progress_and_cleans_temp(settings, recorder):
    payload = b"x" * (3 << 20)  # 3 Mo → plusieurs morceaux de 1 Mo
    transport, _ = recorder(
        lambda r: httpx.Response(
            200, content=payload, headers={"content-length": str(len(payload))}
        )
    )
    seen: list[float] = []
    p = GeoplateformeLidar(settings, transport).laz_path(_tile(), progress=seen.append)
    assert p.stat().st_size == len(payload)
    assert seen and seen[-1] == 1.0 and seen == sorted(seen)
    assert not list(p.parent.glob("*.part"))
