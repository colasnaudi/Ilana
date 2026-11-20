"""CLI de débogage du pipeline : python -m worker.cli <commande>.

Exemples :
    python -m worker.cli process --parcel 40094:B:141 --out out/ --offline
    python -m worker.cli process --parcel parcelle.geojson --out out/ --source raster
"""

import argparse
import csv
import json
import re
import sys
from pathlib import Path

import numpy as np
import rasterio
from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry
from sylva_geodata.cadastre import make_cadastre_client
from sylva_geodata.geom import to_l93
from sylva_geodata.lidar import make_lidar_source
from sylva_geodata.settings import GeodataSettings

from worker import jobs
from worker.pipeline.config import DEFAULT_CONFIG, load_config
from worker.pipeline.errors import PipelineError
from worker.pipeline.run import TREE_COLUMNS, PipelineResult, run_pipeline

IDU_RE = re.compile(r"^(\d[\dAB]\d{3})(\d{3})([0-9A-Z]{2})(\d{4})$")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m worker.cli", description="Outils Sylva")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("ping", help="Vérifie que le worker s'importe et répond")

    p = sub.add_parser("process", help="Traite une parcelle de bout en bout (hors file de jobs)")
    p.add_argument(
        "--parcel",
        required=True,
        help="Fichier GeoJSON (WGS84), identifiant à 14 caractères ou INSEE:SECTION:NUMERO",
    )
    p.add_argument("--out", required=True, type=Path, help="Dossier de sortie")
    p.add_argument("--offline", action="store_true", help="N'utiliser que data/samples")
    p.add_argument("--source", choices=["cloud", "raster"], default="cloud")
    p.add_argument("--group", choices=["resineux", "feuillus"], default=None)
    p.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    p.add_argument("--quiet", action="store_true", help="Ne pas afficher la progression")
    return parser


def resolve_parcel(arg: str, settings: GeodataSettings) -> tuple[BaseGeometry, str]:
    """Renvoie la géométrie Lambert-93 et un libellé."""
    path = Path(arg)
    if path.suffix.lower() in (".geojson", ".json") and path.exists():
        data = json.loads(path.read_text())
        if data.get("type") == "FeatureCollection":
            data = data["features"][0]
        geom = data.get("geometry", data)
        return to_l93(shape(geom)), path.stem
    if m := IDU_RE.match(arg.upper()):
        insee, _prefix, section, numero = m.groups()
    else:
        parts = arg.split(":")
        if len(parts) != 3:
            raise SystemExit(f"Parcelle non reconnue : {arg!r}")
        insee, section, numero = parts
    parcel = make_cadastre_client(settings).search(insee, section, numero)
    if parcel is None:
        raise SystemExit(f"Parcelle introuvable : {arg}")
    return to_l93(shape(parcel.geometry)), parcel.idu


def write_outputs(result: PipelineResult, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    cols = result.trees.to_json_columns()
    with (out / "trees.csv").open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(TREE_COLUMNS)
        w.writerows(zip(*(cols[c] for c in TREE_COLUMNS), strict=True))
    profile = {
        "driver": "GTiff",
        "dtype": "float32",
        "count": 1,
        "crs": "EPSG:2154",
        "compress": "deflate",
    }
    g = result.grid
    for name, arr in (("dtm", result.dtm), ("chm", result.chm)):
        with rasterio.open(
            out / f"{name}.tif",
            "w",
            height=g.height,
            width=g.width,
            transform=g.transform,
            **profile,
        ) as dst:
            dst.write(arr.astype(np.float32), 1)
    t = result.terrain
    np.savez_compressed(out / "terrain.npz", z=t.z, xmin=t.xmin, ymax=t.ymax, step=t.step)
    (out / "summary.json").write_text(json.dumps(result.summary, indent=2, ensure_ascii=False))


def cmd_process(args: argparse.Namespace) -> int:
    settings = GeodataSettings(offline=True) if args.offline else GeodataSettings()
    geom, label = resolve_parcel(args.parcel, settings)

    def emit(ev: dict) -> None:
        if args.quiet:
            return
        if ev["type"] == "progress":
            print(f"  {ev['stage']:<15} {ev['pct']:5.1f} %", file=sys.stderr)
        elif ev["type"] == "trees":
            print(f"  + lot de {len(ev['batch']['id'])} arbres", file=sys.stderr)

    print(f"Parcelle {label} : {geom.area / 1e4:.2f} ha", file=sys.stderr)
    try:
        result = run_pipeline(
            geom,
            make_lidar_source(settings),
            load_config(args.config),
            emit=emit,
            source=args.source,
            species_group=args.group,
        )
    except PipelineError as exc:
        print(f"Erreur ({exc.code}) : {exc.message}", file=sys.stderr)
        return 3
    write_outputs(result, args.out)
    print(json.dumps(result.summary, ensure_ascii=False))
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "ping":
        print(json.dumps(jobs.ping()))
        return 0
    if args.command == "process":
        return cmd_process(args)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
