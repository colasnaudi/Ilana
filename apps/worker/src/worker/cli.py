"""CLI de débogage du pipeline : python -m worker.cli <commande>."""

import argparse
import json
import sys
from pathlib import Path

from worker import jobs


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m worker.cli", description="Outils Sylva")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("ping", help="Vérifie que le worker s'importe et répond")

    p = sub.add_parser("process", help="Traite une parcelle de bout en bout (hors file de jobs)")
    p.add_argument("--parcel", required=True, help="Fichier GeoJSON ou référence cadastrale")
    p.add_argument("--out", required=True, type=Path, help="Dossier de sortie")
    p.add_argument("--offline", action="store_true", help="N'utiliser que data/samples")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "ping":
        print(json.dumps(jobs.ping()))
        return 0
    if args.command == "process":
        print("Le pipeline sera disponible en phase 2.", file=sys.stderr)
        return 2
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
