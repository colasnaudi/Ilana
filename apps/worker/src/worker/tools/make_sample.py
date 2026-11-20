"""Construit un jeu d'exemple hors ligne à partir d'une parcelle réelle.

    python -m worker.tools.make_sample --insee 40094 --section B --numero 141

Crée data/samples/<idu>/ : parcel.geojson, cloud.laz (nuage découpé, tampon 20 m),
mnt.tif / mns.tif / mnh.tif (rasters IGN 0,5 m sur la même emprise), bdforet.geojson,
sample.json (métadonnées et provenance). Nécessite le réseau.
"""

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path

import rasterio
from rasterio.merge import merge
from shapely.geometry import box, mapping, shape
from sylva_geodata.bdforet import GeoplateformeBDForet
from sylva_geodata.cadastre import ApiCartoCadastre
from sylva_geodata.geom import to_l93
from sylva_geodata.lidar import GeoplateformeLidar, snap_bounds
from sylva_geodata.settings import GeodataSettings

from worker.lidar_io import crop_laz


def write_raster(paths: list[Path], bounds, dest: Path) -> None:
    sources = [rasterio.open(p) for p in paths]
    try:
        data, transform = merge(sources, bounds=bounds, res=0.5)
        profile = sources[0].profile | {
            "driver": "GTiff",
            "height": data.shape[1],
            "width": data.shape[2],
            "transform": transform,
            "crs": "EPSG:2154",  # le GeoTIFF WMS-R a un datum incomplet : on force EPSG:2154
            "compress": "deflate",
            "predictor": 3,
            "tiled": False,
        }
        with rasterio.open(dest, "w", **profile) as out:
            out.write(data)
    finally:
        for s in sources:
            s.close()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--insee", required=True)
    ap.add_argument("--section", required=True)
    ap.add_argument("--numero", required=True)
    ap.add_argument("--buffer", type=float, default=20.0)
    ap.add_argument("--out", type=Path, default=Path("data/samples"))
    args = ap.parse_args(argv)

    settings = GeodataSettings(offline=False)
    parcel = ApiCartoCadastre(settings).search(args.insee, args.section, args.numero)
    if parcel is None:
        raise SystemExit("Parcelle introuvable")
    geom = to_l93(shape(parcel.geometry))
    bounds = snap_bounds(geom.buffer(args.buffer).bounds)
    folder = args.out / parcel.idu
    folder.mkdir(parents=True, exist_ok=True)
    print(f"Parcelle {parcel.idu} ({parcel.commune}), {geom.area / 1e4:.2f} ha, emprise {bounds}")

    feature = {
        "type": "Feature",
        "geometry": parcel.geometry,
        "properties": {
            "idu": parcel.idu,
            "code_insee": parcel.code_insee,
            "section": parcel.section,
            "numero": parcel.numero,
            "nom_com": parcel.commune,
            "contenance": parcel.contenance_m2,
        },
    }
    (folder / "parcel.geojson").write_text(json.dumps(feature, ensure_ascii=False, indent=1))

    lidar = GeoplateformeLidar(settings)
    tiles = lidar.tiles_for(box(*bounds))
    print("Dalles :", ", ".join(t.name for t in tiles))
    laz = [lidar.laz_path(t) for t in tiles]
    n = crop_laz(laz, bounds, folder / "cloud.laz")
    print(f"Nuage découpé : {n} points")

    for kind in ("mnt", "mns", "mnh"):
        write_raster(lidar.raster_paths(kind, bounds), bounds, folder / f"{kind}.tif")
        print(f"Raster {kind} écrit")

    feats = GeoplateformeBDForet(settings).features(box(*bounds))
    fc = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:EPSG::2154"}},
        "features": [
            {
                "type": "Feature",
                "geometry": mapping(shape(f["geometry"])),
                "properties": f["properties"],
            }
            for f in feats
        ],
    }
    (folder / "bdforet.geojson").write_text(json.dumps(fc, ensure_ascii=False))
    print(f"BD Forêt : {len(feats)} polygones")

    meta = {
        "idu": parcel.idu,
        "commune": parcel.commune,
        "bounds_l93": list(bounds),
        "buffer_m": args.buffer,
        "point_count": n,
        "lidar_tiles": [t.model_dump() for t in tiles],
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "licence": "Licence Ouverte Etalab 2.0 — sources IGN (LiDAR HD, BD Forêt V2, PCI Express)",
    }
    (folder / "sample.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
