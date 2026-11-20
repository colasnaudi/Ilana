from conftest import SAMPLES
from shapely.geometry import box, mapping, shape
from sylva_geodata.bdforet import OfflineBDForet, aggregate_cover
from sylva_geodata.geom import to_l93


def _feat(geom, code, tfv, essence):
    return {
        "geometry": mapping(geom),
        "properties": {"code_tfv": code, "tfv": tfv, "essence": essence},
    }


def test_aggregate_cover_shares_and_dominant():
    parcel = box(0, 0, 100, 100)
    feats = [
        _feat(
            box(-50, 0, 60, 100), "FF2-51-51", "Forêt fermée de pin maritime pur", "Pin maritime"
        ),
        _feat(box(60, 0, 90, 100), "FF1-49-49", "Forêt fermée de chênes", "Chênes décidus"),
        _feat(box(90, 0, 200, 100), "LA4", "Lande ligneuse", "NR"),
    ]
    cover = aggregate_cover(feats, parcel)
    assert cover.dominant_essence == "Pin maritime"
    assert round(cover.forest_share, 3) == 0.9
    assert [round(s.share, 2) for s in cover.shares] == [0.6, 0.3, 0.1]


def test_aggregate_cover_non_forest():
    cover = aggregate_cover([_feat(box(0, 0, 10, 10), "LA4", "Lande", "NR")], box(0, 0, 10, 10))
    assert cover.dominant_essence is None
    assert cover.forest_share == 0


def test_offline_sample_is_maritime_pine():
    import json

    parcel = json.loads((SAMPLES / "400940000B0141" / "parcel.geojson").read_text())
    cover = OfflineBDForet(SAMPLES).cover(to_l93(shape(parcel["geometry"])))
    assert cover.dominant_essence == "Pin maritime"
    assert cover.forest_share > 0.95
