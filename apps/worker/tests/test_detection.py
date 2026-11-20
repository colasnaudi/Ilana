import numpy as np
import pytest
from synthetic import match, synthetic_chm
from worker.pipeline.config import load_config
from worker.pipeline.rasters import fill_pits_and_smooth
from worker.pipeline.trees import detect_treetops, segment_crowns, window_for

CFG = load_config()
RES = 0.5


def _detect(chm, min_h=None):
    raw, sm = fill_pits_and_smooth(chm, CFG.chm, RES)
    rows, cols = detect_treetops(
        sm, RES, window_for(CFG.detection, "resineux"), min_h or CFG.detection.tree_min_height_m
    )
    return raw, sm, rows, cols


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_detects_at_least_90_percent_of_synthetic_trees(seed):
    chm, truth, _ = synthetic_chm(seed=seed)
    _, _, rows, cols = _detect(chm)
    found = np.column_stack([(cols + 0.5) * RES, (rows + 0.5) * RES])
    matched = match(found, truth, tol=1.5)
    recall = matched / len(truth)
    precision = matched / len(found)
    assert recall >= 0.9, f"rappel {recall:.2f}"
    assert precision >= 0.9, f"précision {precision:.2f}"


def test_dense_stand_still_above_90_percent():
    # Peuplement serré : 4,5 m entre tiges, houppiers qui se touchent.
    chm, truth, _ = synthetic_chm(spacing_m=4.5, jitter_m=0.5, seed=3)
    _, _, rows, cols = _detect(chm)
    found = np.column_stack([(cols + 0.5) * RES, (rows + 0.5) * RES])
    assert match(found, truth, tol=1.5) / len(truth) >= 0.9


def test_min_height_filters_low_vegetation():
    chm, _, _ = synthetic_chm(h_range=(3.0, 4.5), seed=4)
    _, _, rows, _ = _detect(chm)
    assert len(rows) == 0
    _, _, rows, _ = _detect(chm, min_h=CFG.detection.regen_min_height_m)
    assert len(rows) > 0


def test_flat_plateau_gives_single_top():
    chm = np.zeros((40, 40), np.float32)
    chm[18:22, 18:22] = 15.0
    _, _sm, rows, _cols = _detect(chm)
    assert len(rows) == 1


def test_segmentation_one_crown_per_top_with_plausible_size():
    chm, _truth, heights = synthetic_chm(seed=5)
    raw, sm, rows, cols = _detect(chm)
    crowns = segment_crowns(raw, sm, rows, cols, CFG.segmentation)
    assert set(np.unique(crowns.labels)) - {0} == set(range(1, len(rows) + 1))
    diam = 2 * np.sqrt(crowns.area_px * RES**2 / np.pi)
    assert 2.0 < np.median(diam) < 6.0  # spacing 6 m
    # La hauteur mesurée (MNH brut) correspond à la hauteur vraie.
    assert abs(np.median(crowns.height) - np.median(heights)) < 1.0


def test_pits_are_filled():
    chm = np.full((20, 20), 15.0, np.float32)
    chm[10, 10] = 0.0  # pulse laser passé entre les aiguilles
    raw, _ = fill_pits_and_smooth(chm, CFG.chm, RES)
    assert raw[10, 10] == 15.0


def test_noisy_canopy_still_above_90_percent():
    # Bruit de 0,5 m sur le MNH (rugosité des houppiers, densité de points variable).
    chm, truth, _ = synthetic_chm(spacing_m=4.5, jitter_m=1.0, seed=7)
    chm = np.clip(chm + np.random.default_rng(1).normal(0, 0.5, chm.shape), 0, None)
    _, _, rows, cols = _detect(chm.astype(np.float32))
    found = np.column_stack([(cols + 0.5) * RES, (rows + 0.5) * RES])
    assert match(found, truth, tol=1.5) / len(truth) >= 0.9


def test_known_limit_very_dense_stand_is_undercounted():
    # Limite connue (documentée dans PLAN.md) : sous ~3,5 m entre tiges, des cimes fusionnent.
    # Ce test fige le comportement ; s'il échoue après un réglage, mettre à jour la doc.
    chm, truth, _ = synthetic_chm(spacing_m=3.0, jitter_m=1.0, seed=7)
    _, _, rows, cols = _detect(chm)
    found = np.column_stack([(cols + 0.5) * RES, (rows + 0.5) * RES])
    recall = match(found, truth, tol=1.5) / len(truth)
    assert recall < 0.9
