"""Données de l'illustration de la page d'accueil : arbres réels de la parcelle d'exemple.

    uv run python -m worker.cli process --parcel 40094:B:141 --offline --out /tmp/escource
    uv run python -m worker.tools.make_landing_data /tmp/escource/trees.csv \\
        data/samples/400940000B0141/parcel.geojson apps/web/src/landing/escource.json

Coordonnées en mètres, relatives au coin nord-ouest de l'emprise de la parcelle (y vers le bas,
comme en SVG). Arbres : [x, y, hauteur, diamètre du houppier].
"""

import csv
import json
import sys
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import shape


def main(trees_csv: str, parcel_geojson: str, out: str) -> None:
    to_l93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
    geom = shape(json.loads(Path(parcel_geojson).read_text())["geometry"])
    poly = max(getattr(geom, "geoms", [geom]), key=lambda g: g.area)
    ring = [to_l93(x, y) for x, y in poly.exterior.coords]
    x0 = min(p[0] for p in ring)
    y1 = max(p[1] for p in ring)
    w = max(p[0] for p in ring) - x0
    h = y1 - min(p[1] for p in ring)
    with open(trees_csv, newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["regen"] == "False"]
    data = {
        "source": "Parcelle 40094 B 141 (Escource), LiDAR HD IGN acquis le 22/08/2023",
        "width": round(w, 1),
        "height": round(h, 1),
        "outline": [[round(x - x0, 1), round(y1 - y, 1)] for x, y in ring],
        "trees": [
            [
                round(float(r["x"]) - x0, 1),
                round(y1 - float(r["y"]), 1),
                round(float(r["height"]), 1),
                round(float(r["crown_diameter_m"]), 1),
            ]
            for r in rows
        ],
    }
    Path(out).write_text(json.dumps(data, separators=(",", ":")))
    print(f"{len(data['trees'])} arbres -> {out}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
