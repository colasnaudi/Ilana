from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel

DEFAULT_CONFIG = Path(__file__).resolve().parents[3] / "config" / "pipeline.yaml"
LIMITS = Path(__file__).resolve().parents[5] / "shared" / "config" / "limits.yaml"


class FootprintCfg(BaseModel):
    buffer_m: float
    max_area_ha: float = 200.0  # surchargée par shared/config/limits.yaml


class RastersCfg(BaseModel):
    resolution_m: float
    ground_classes: list[int]
    dsm_classes: list[int]
    dsm_fill_iterations: int
    max_canopy_height_m: float


class ChmCfg(BaseModel):
    pit_threshold_m: float
    smoothing_sigma_m: float


class WindowCfg(BaseModel):
    a: float
    b: float
    min: float
    max: float

    def radius(self, h):
        import numpy as np

        return np.clip(self.a + self.b * np.asarray(h), self.min, self.max)


class DetectionCfg(BaseModel):
    tree_min_height_m: float
    regen_min_height_m: float
    window: dict[str, WindowCfg]
    default_group: str


class SegmentationCfg(BaseModel):
    mask_min_height_m: float
    relative_height_min: float


class ProcessingCfg(BaseModel):
    block_px: int
    halo_px: int
    batch_size: int


class TerrainStep(BaseModel):
    max_area_ha: float
    step_m: float


class TerrainCfg(BaseModel):
    steps: list[TerrainStep]

    def step_for(self, area_ha: float) -> float:
        return next(s.step_m for s in self.steps if area_ha <= s.max_area_ha)


class PipelineConfig(BaseModel):
    footprint: FootprintCfg
    rasters: RastersCfg
    chm: ChmCfg
    detection: DetectionCfg
    segmentation: SegmentationCfg
    processing: ProcessingCfg
    terrain: TerrainCfg


SpeciesGroup = Literal["resineux", "feuillus"]


def load_config(path: Path | None = None, limits: Path | None = None) -> PipelineConfig:
    cfg = PipelineConfig.model_validate(yaml.safe_load((path or DEFAULT_CONFIG).read_text()))
    limits_path = limits or LIMITS
    if limits_path.exists():
        cfg.footprint.max_area_ha = yaml.safe_load(limits_path.read_text())["max_area_ha"]
    return cfg
