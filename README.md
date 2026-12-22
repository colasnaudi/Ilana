<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/src/design-system/assets/Logos/ilana-logo-reverse.svg">
  <img src="apps/web/src/design-system/assets/Logos/ilana-logo.svg" alt="Ilana" width="320">
</picture>

### Ta forêt, arbre par arbre.

Estime le nombre d'arbres, le volume et la valeur du bois d'une parcelle forestière française,<br>
à partir des relevés LiDAR HD de l'IGN, et explore-la en 3D.

[![CI](https://github.com/colasnaudi/Ilana/actions/workflows/ci.yml/badge.svg)](https://github.com/colasnaudi/Ilana/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-1E3A2B?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-2F5D3F?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-4C8159?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-1E3A2B?logo=threedotjs&logoColor=white)
![PostGIS](https://img.shields.io/badge/PostGIS-3.5-2F5D3F?logo=postgresql&logoColor=white)

[Fonctionnalités](#fonctionnalités) · [Démarrage](#démarrage) · [Comment ça marche](#comment-ça-marche) · [Limites](#limites) · [Développement](#développement-hors-docker)

<img src="apps/web/public/landing/apercu-3d.webp" alt="Vue 3D d'une parcelle de pin maritime : 1 103 arbres colorés selon leur hauteur, avec la valeur estimée et les indicateurs du peuplement" width="900">

</div>

## Le projet

L'IGN publie en données ouvertes un relevé laser aérien du territoire, le LiDAR HD. Ilana s'en sert pour répondre à une question simple de propriétaire : **qu'est-ce qui pousse sur ma parcelle, et combien ça vaut ?**

Tu cherches une parcelle, Ilana repère chaque arbre dans le nuage de points, mesure sa hauteur et son houppier, puis en déduit le volume de bois sur pied, l'accroissement annuel et une fourchette de valeur. Sans compte à créer, sans clé d'API.

> [!IMPORTANT]
> **Estimation indicative.** Les coefficients (diamètre, volume, accroissement, prix) sont des valeurs de départ, pas encore calibrées sur des mesures de terrain. Ilana ne remplace pas une expertise forestière.

## Fonctionnalités

- **Trouver une parcelle** par commune, adresse, référence cadastrale (`40094 B 141`) ou clic sur la carte, ou dessiner une zone à la main.
- **Voir les arbres apparaître** au fil du calcul, dans une scène 3D posée sur le relief réel et colorée par hauteur, volume ou valeur. Un clic sur un arbre ouvre sa fiche.
- **Lire le peuplement** : tiges par hectare, hauteur moyenne et dominante, diamètre moyen, surface terrière, volume, accroissement, histogramme des hauteurs.
- **Ajuster les hypothèses** (essence, âge, prix, taux de prélèvement) avec un recalcul instantané.
- **Savoir à quoi s'en tenir** : une fourchette plutôt qu'un chiffre unique, et un niveau de confiance avec ses motifs.
- **Totaliser ses terres** dans « Mes parcelles », gardées dans le navigateur.
- **Exporter** les arbres en CSV ou un résumé imprimable.

Sept essences ou groupes sont pris en charge : pin maritime, pin sylvestre, Douglas, autres résineux, chêne, hêtre et autres feuillus.

| Accueil | Choix de la parcelle |
|---|---|
| ![Page d'accueil d'Ilana avec la recherche de parcelle et la carte des houppiers](docs/images/accueil.webp) | ![Parcelle B 141 à Escource sélectionnée sur la photo aérienne](docs/images/carte.webp) |

## Démarrage

Prérequis : Docker avec Docker Compose v2.

```bash
git clone https://github.com/colasnaudi/Ilana.git
cd Ilana
docker compose up --build
```

Puis ouvrir <http://localhost:5173> et essayer la parcelle d'exemple `40094 B 141`, des pins maritimes à Escource, dans les Landes. L'application est sous `/carte` ; son pied de panneau doit afficher « Services opérationnels ».

La première estimation d'un secteur télécharge une dalle LiDAR entière (115 Mo pour celle de l'exemple) ; elle reste ensuite en cache pour les parcelles voisines.

| Service | URL / port | Rôle |
|---|---|---|
| `web` | <http://localhost:5173> | Interface (serveur Vite, rechargement à chaud) |
| `api` | <http://localhost:8000/docs> | API FastAPI (OpenAPI) ; aussi joignable via `/api` depuis le front |
| `worker` | (aucun) | Traitement LiDAR (file RQ) |
| `db` | 5433 sur l'hôte | PostgreSQL 17 + PostGIS 3.5 (migrations appliquées au démarrage de l'API) |
| `redis` | 6379 (interne) | File de jobs et diffusion de la progression |

Aucun fichier `.env` n'est nécessaire en développement : toutes les variables ont une valeur par défaut. Pour les surcharger, copier `.env.example` en `.env`.

La configuration Docker fournie est prévue pour le développement. En production, le serveur statique doit renvoyer `index.html` pour `/carte` (repli d'application monopage), et le mot de passe PostgreSQL par défaut doit être changé.

## Comment ça marche

```mermaid
flowchart LR
    web["<b>web</b><br>React, MapLibre, three.js"]
    api["<b>api</b><br>FastAPI"]
    redis[("Redis<br>file RQ, pub/sub")]
    worker["<b>worker</b><br>pipeline LiDAR"]
    db[("PostGIS")]
    ign["IGN<br>LiDAR HD, cadastre, BD Forêt"]

    web -- "REST" --> api
    api -- "WebSocket : arbres en direct" --> web
    api -- "jobs" --> redis --> worker
    worker -- "progression" --> redis
    api <--> db
    worker --> db
    ign --> worker
    ign --> api
```

1. **Emprise** : la parcelle vient du cadastre, son essence dominante de la BD Forêt.
2. **Nuage de points** : seuls les points utiles de la dalle LiDAR HD sont décompressés, grâce à l'index COPC.
3. **Modèles de hauteur** : le sol (MNT) et la surface (MNS) sont calculés à 50 cm ; leur différence donne la hauteur de la végétation (MNH).
4. **Détection** : chaque cime est un maximum local, cherché dans une fenêtre qui s'élargit avec la hauteur ; une segmentation *watershed* délimite ensuite les houppiers.
5. **Estimation** : hauteur et houppier donnent le diamètre, puis le volume, la catégorie de bois et la valeur.

Le modèle d'estimation existe en Python (API) et en TypeScript (recalcul instantané dans le navigateur). Des cas de test partagés vérifient que les deux donnent les mêmes résultats.

## Limites

- **Coefficients à calibrer.** C'est la limite principale : ils sont tous dans [`shared/config/species.yaml`](shared/config/species.yaml) et signalés comme tels dans l'interface.
- **Peuplements très serrés.** Sous environ 3,5 m d'espacement, des cimes voisines fusionnent et des arbres manquent : sur données synthétiques, 67 % sont retrouvés à 3,5 m et 46 % à 3 m.
- **Feuillus.** Leurs cimes sont moins nettes, donc le comptage et les diamètres sont moins fiables. Le niveau de confiance en tient compte.
- **Couverture.** Il faut que l'IGN ait publié le LiDAR HD du secteur. La surface est limitée à 200 ha par défaut.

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

Ces scénarios visent `http://localhost:5173/carte` (modifiable avec `SYLVA_URL`). Prérequis : pile lancée (`docker compose up`) et Google Chrome installé ; aucun navigateur n'est téléchargé (playwright-core pilote le Chrome local, chemin modifiable avec `CHROME_PATH`) :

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
apps/web          Front React + TypeScript (MapLibre, react-three-fiber)
apps/api          API FastAPI
apps/worker       Pipeline LiDAR, jobs RQ, CLI
packages/core     Schémas et modèle d'estimation Python
packages/geodata  Clients des sources de données (IGN, cadastre)
packages/db       Modèle de données et migrations Alembic
shared/           Essences, limites et cas de test partagés Python / TypeScript
data/samples/     Jeu de données hors ligne
docs/             Documentation
```

Le code utilise encore le nom interne du projet, **Sylva** (`sylva_core`, `SYLVA_*`).

Pour aller plus loin : [`PLAN.md`](PLAN.md) (avancement et décisions techniques), [`docs/api.md`](docs/api.md) (API), [`docs/data-sources.md`](docs/data-sources.md) (sources de données) et [le design system](apps/web/src/design-system/README.md).

## Données

Sources : IGN (LiDAR HD, BD Forêt V2, Parcellaire Express) et DGFiP (cadastre), sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Ilana est un projet indépendant, sans lien avec ces organismes.

## Licence

Le code est publié sous licence [MIT](LICENSE). Les données IGN et DGFiP, dont l'échantillon de `data/samples/`, restent sous Licence Ouverte 2.0.
