from pathlib import Path

import laspy
import numpy as np
from worker.lidar_io import crop_laz

SAMPLE = Path(__file__).resolve().parents[3] / "data/samples/400940000B0141/cloud.laz"


def test_crop_laz_keeps_only_points_in_bounds(tmp_path):
    bounds = (376250.0, 6352450.0, 376280.0, 6352480.0)
    n = crop_laz([SAMPLE], bounds, tmp_path / "crop.laz")
    las = laspy.read(tmp_path / "crop.laz")
    assert n == len(las.points) > 1000
    assert las.x.min() >= bounds[0] and las.x.max() <= bounds[2]
    assert las.y.min() >= bounds[1] and las.y.max() <= bounds[3]
    assert las.header.parse_crs().to_epsg() == 2154
    assert 2 in np.unique(las.classification)  # le sol est conservé
