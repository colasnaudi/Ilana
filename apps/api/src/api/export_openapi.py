"""Exporte le schéma OpenAPI : python -m api.export_openapi [chemin]

Le front génère ses types TypeScript à partir de ce fichier (pnpm --filter web gen:api).
"""

import json
import sys
from pathlib import Path

from api.main import create_app

DEFAULT = Path(__file__).resolve().parents[4] / "apps" / "web" / "src" / "api" / "openapi.json"


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT
    out.write_text(json.dumps(create_app().openapi(), ensure_ascii=False, indent=2) + "\n")
    print(f"OpenAPI écrit dans {out}")


if __name__ == "__main__":
    main()
