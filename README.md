# Ilana, estimation de parcelles forestières

Ilana (nom de code interne : Sylva) estime, pour une parcelle forestière, le nombre d'arbres, leur hauteur, le volume de bois sur pied, l'accroissement annuel et une fourchette de valeur, à partir du LiDAR HD de l'IGN, avec une visualisation 3D de la parcelle.

> **Estimation indicative.** Ilana produit une estimation automatique à partir de données publiques et de coefficients à calibrer. Elle ne remplace pas une expertise forestière.

État d'avancement et décisions techniques : [`PLAN.md`](PLAN.md).

## Démarrage

Prérequis : Docker avec Docker Compose v2.

```bash
docker compose up --build
```

Puis ouvrir <http://localhost:5173> : la page d'accueil. L'application (carte, estimation, 3D, « Mes parcelles ») est sous `/carte` ; son pied de panneau doit afficher « Services opérationnels ».

En production, le serveur statique doit renvoyer `index.html` pour `/carte` (repli d'application monopage), comme le font `vite` et `vite preview`.

| Service | URL / port | Rôle |
|---|---|---|
| `web` | <http://localhost:5173> | Interface (serveur Vite, rechargement à chaud) |
| `api` | <http://localhost:8000/docs> | API FastAPI (OpenAPI) ; aussi joignable via `/api` depuis le front |
| `worker` | — | Traitement LiDAR (file RQ) |
| `db` | 5433 sur l'hôte | PostgreSQL 17 + PostGIS 3.5 (migrations appliquées au démarrage de l'API) |
| `redis` | 6379 (interne) | File de jobs et diffusion de la progression |

Aucun fichier `.env` n'est nécessaire en développement : toutes les variables ont une valeur par défaut. Pour les surcharger, copier `.env.example` en `.env`.

## Développement hors Docker

Prérequis : [uv](https://docs.astral.sh/uv/), Node ≥ 22.12, pnpm.

```bash
uv sync --all-packages          # environnement Python (api + worker + core)
pnpm install                    # dépendances front

uv run ruff check . && uv run ruff format --check .
uv run pytest

pnpm --filter web lint
pnpm --filter web typecheck
pnpm --filter web test
pnpm --filter web dev           # front sur :5173, proxy vers une API sur :8000
```

CLI du worker :

```bash
uv run python -m worker.cli ping
uv run python -m worker.cli process --parcel 40094:B:141 --out sortie/ --offline   # échantillon hors ligne
uv run python -m worker.cli process --parcel parcelle.geojson --out sortie/ --source raster
```

## Vérifications dans un vrai navigateur

Ils visent `http://localhost:5173/carte` (modifiable avec `SYLVA_URL`). Pile lancée (`docker compose up`) et Google Chrome installé ; aucun navigateur n'est téléchargé (playwright-core pilote le Chrome local, chemin modifiable avec `CHROME_PATH`) :

```bash
pnpm --filter web e2e           # carte, recherche, estimation, vue 3D, clic, dessin
pnpm --filter web e2e:results   # panneau de résultats, réglages, CSV, résumé imprimé en PDF
pnpm --filter web e2e:errors    # zone trop grande, zone sans LiDAR (en mer), parcelle coupée
pnpm --filter web e2e:portfolio # page d'accueil, Mes parcelles : ajout, total, CSV, rechargement, réouverture
pnpm --filter web e2e:a11y      # audit axe-core WCAG 2.1 A/AA : accueil, carte, parcelle, résultats, Mes parcelles
pnpm --filter web perf3d        # images/s de la 3D à 50 000 et 100 000 arbres (GPU réel)
```

Captures et fichiers produits dans `apps/web/e2e/screenshots/` (ignoré par git). Ces scénarios ont besoin du réseau (services IGN) : ils ne tournent pas en CI.

## API

Voir [`docs/api.md`](docs/api.md) : routes, cache, format binaire des arbres, événements WebSocket.

Les tests d'API utilisent une vraie PostGIS (base `sylva_test` créée automatiquement sur le service `db`, port 5433) ; lancer `docker compose up -d db` avant `uv run pytest`.

## Organisation

```
apps/web       Front React + TypeScript (MapLibre, react-three-fiber)
apps/api       API FastAPI
apps/worker    Pipeline LiDAR, jobs RQ, CLI
packages/core  Code Python partagé (schémas, modèle d'estimation)
shared/        Cas de test partagés Python / TypeScript
data/samples/  Jeu de données hors ligne
docs/          Documentation (sources de données…)
```

## Données

Données ouvertes IGN et Etalab (LiDAR HD, BD Forêt V2, cadastre), Licence Ouverte 2.0. Le détail des sources est dans `docs/data-sources.md` (phase 1).

## Design system

L'interface suit le design system **Ilana**, copié dans `apps/web/src/design-system/` (tokens, logos, règles de ton et d'accessibilité dans son `README.md`). Les tokens sont exposés en utilitaires Tailwind dans `apps/web/src/index.css` (`bg-surface`, `text-ink`, `bg-brand`…). Pour une nouvelle version, remplacer la copie sans la retoucher.
