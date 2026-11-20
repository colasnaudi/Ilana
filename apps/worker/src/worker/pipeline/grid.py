from dataclasses import dataclass

import numpy as np
from affine import Affine

Bounds = tuple[float, float, float, float]


@dataclass(frozen=True)
class Grid:
    """Grille raster nord en haut : la ligne 0 est au nord (ymax)."""

    xmin: float
    ymax: float
    res: float
    width: int
    height: int

    @classmethod
    def from_bounds(cls, bounds: Bounds, res: float) -> "Grid":
        xmin, ymin, xmax, ymax = bounds
        return cls(
            xmin=xmin,
            ymax=ymax,
            res=res,
            width=round((xmax - xmin) / res),
            height=round((ymax - ymin) / res),
        )

    @property
    def shape(self) -> tuple[int, int]:
        return (self.height, self.width)

    @property
    def bounds(self) -> Bounds:
        return (
            self.xmin,
            self.ymax - self.height * self.res,
            self.xmin + self.width * self.res,
            self.ymax,
        )

    @property
    def transform(self) -> Affine:
        return Affine(self.res, 0, self.xmin, 0, -self.res, self.ymax)

    def rowcol(self, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Indices (ligne, colonne) et masque des points tombant dans la grille."""
        col = np.floor((x - self.xmin) / self.res).astype(np.int64)
        row = np.floor((self.ymax - y) / self.res).astype(np.int64)
        ok = (col >= 0) & (col < self.width) & (row >= 0) & (row < self.height)
        return row, col, ok

    def xy(self, row: np.ndarray, col: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Coordonnées des centres de pixels."""
        return self.xmin + (np.asarray(col) + 0.5) * self.res, self.ymax - (
            np.asarray(row) + 0.5
        ) * self.res
