import numpy as np
from worker.pipeline.config import load_config
from worker.pipeline.grid import Grid
from worker.pipeline.rasters import Accumulator, build_dsm, build_dtm

CFG = load_config()


def _points(grid, rng, n=40_000):
    xmin, ymin, xmax, ymax = grid.bounds
    x = rng.uniform(xmin, xmax, n)
    y = rng.uniform(ymin, ymax, n)
    return x, y


def test_grid_roundtrip():
    g = Grid.from_bounds((100.0, 200.0, 110.0, 205.0), 0.5)
    assert g.shape == (10, 20)
    r, c, ok = g.rowcol(np.array([100.1, 109.9]), np.array([204.9, 200.1]))
    assert ok.all() and r.tolist() == [0, 9] and c.tolist() == [0, 19]
    x, y = g.xy(np.array([0]), np.array([0]))
    assert (x[0], y[0]) == (100.25, 204.75)


def test_dtm_interpolates_holes_on_a_plane():
    rng = np.random.default_rng(0)
    g = Grid.from_bounds((0.0, 0.0, 40.0, 40.0), 0.5)
    x, y = _points(g, rng)
    z = 10 + 0.1 * x + 0.05 * y
    # Trou de 8 m x 8 m sans point sol (sous un arbre par exemple).
    hole = (x > 15) & (x < 23) & (y > 15) & (y < 23)
    cls = np.where(hole, 5, 2)
    acc = Accumulator(g, CFG.rasters)
    acc.add(x, y, z, cls)
    dtm = build_dtm(acc)
    cx, cy = g.xy(*np.indices(g.shape))
    expected = 10 + 0.1 * cx + 0.05 * cy
    # La moyenne par cellule et l'interpolation restent sur le plan (pente ≤ 0,1 → écart < 3 cm).
    assert np.abs(dtm - expected).max() < 0.05


def test_dsm_takes_max_and_excludes_buildings():
    g = Grid.from_bounds((0.0, 0.0, 2.0, 2.0), 0.5)
    x = np.array([0.2, 0.3, 1.2, 1.7])
    y = np.array([1.8, 1.7, 1.2, 0.2])
    z = np.array([20.0, 25.0, 30.0, 0.0])
    cls = np.array([5, 4, 6, 2])  # 6 = bâtiment, exclu du MNS
    acc = Accumulator(g, CFG.rasters)
    acc.add(x, y, z, cls)
    dtm = np.zeros(g.shape, np.float32)
    dsm = build_dsm(acc, dtm)
    assert dsm[0, 0] == 25.0
    assert dsm[1, 2] < 30.0


def test_copc_bounded_read_equals_full_read(tmp_path):
    """La lecture COPC par blocs donne exactement le même raster que la lecture complète,
    y compris quand l'emprise coupe les blocs (aucun point compté deux fois)."""
    from pathlib import Path

    import laspy

    sample = Path(__file__).resolve().parents[3] / "data/samples/400940000B0141/cloud.laz"
    # Écrit une copie COPC de l'échantillon ? laspy ne sait pas écrire du COPC :
    # on compare donc la requête COPC sur la dalle complète si elle est en cache, sinon
    # on vérifie au moins le chemin non-COPC sur l'échantillon.
    tile = (
        Path(__file__).resolve().parents[3]
        / "data/cache/lidar/LHD_FXX_0376_6353_PTS_LAMB93_IGN69.copc.laz"
    )
    g = Grid.from_bounds((376133.25, 6352310.25, 376398.25, 6352625.25), 0.5)
    ref = Accumulator(g, CFG.rasters)
    ref.add_laz([sample])
    if not tile.exists():
        assert ref.points > 2_000_000
        return
    with laspy.open(tile) as r:
        assert any(v.user_id == "copc" for v in r.header.vlrs)
    acc = Accumulator(g, CFG.rasters)
    acc.add_laz([tile])
    # Les 181 points pile sur le bord max sont exclus des deux côtés par la grille.
    assert acc.points == ref.points
    assert np.array_equal(acc.ground_cnt, ref.ground_cnt)
    assert np.allclose(acc.dsm, ref.dsm)
