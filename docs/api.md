# API Sylva

Schéma complet : <http://localhost:8000/docs> (OpenAPI exporté dans `apps/web/src/api/openapi.json`, types TypeScript générés dans `apps/web/src/api/schema.d.ts` par `pnpm --filter web gen:api`).

Depuis le front, toutes les routes passent par le préfixe `/api` (proxy Vite) ; le WebSocket par `/ws`.

Erreurs : statut HTTP + `{"detail": {"code": "...", "message": "..."}}`, `message` en français, `code` stable (`parcel_not_found`, `parcel_too_large`, `unknown_species`, `invalid_geometry`, `invalid_request`, `source_unavailable`, `estimation_not_found`, `not_ready`).

## Routes

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/parcels/search?insee=&section=&numero=` | Parcelle par référence cadastrale (section `B` ou `0B`, numéro `141` ou `0141`) |
| GET | `/parcels/at?lon=&lat=` | Parcelle sous un point (WGS84) |
| POST | `/parcels/forest-cover` | BD Forêt sur une géométrie : couverture, essence suggérée, `is_forest` |
| GET | `/geocode?q=&index=address\|parcel` | Recherche d'adresse / commune / parcelle |
| POST | `/estimations` | Crée une estimation (ou réutilise un résultat) |
| GET | `/estimations/{id}` | Statut, résumé du pipeline, indicateurs, erreurs |
| GET | `/estimations/{id}/trees[?format=bin]` | Arbres (JSON colonnes ou binaire) |
| GET | `/estimations/{id}/terrain` | MNT sous-échantillonné pour la 3D |
| WS | `/ws/estimations/{id}` | Progression et arbres en direct |
| GET | `/config/species` | Essences et coefficients (à calibrer) |
| GET | `/config/limits` | Limites (surface maximale) |
| GET | `/health` | État de la base, de Redis et des workers |

## Création et cache

`POST /estimations` accepte `geometry` (GeoJSON WGS84) **ou** `parcel` (`{insee, section, numero}`), plus `params` (`species`, `age_years`, `harvest_rate`, `price_factor`, `price_overrides`) et `source` (`cloud` par défaut, `raster` pour les MNT/MNS IGN).

Le pipeline produit un **run**, mis en cache sous la clé `sha256(géométrie normalisée au cm | version du pipeline | source | groupe d'essence)`. Le groupe (résineux/feuillus) fait partie de la clé car il change la fenêtre de détection des cimes. Une nouvelle demande sur la même géométrie avec d'autres prix, un autre âge ou une autre essence du même groupe réutilise le run (`cached: true`), qu'il soit terminé ou encore en cours. Un run en file ou en cours sans mise à jour depuis `stale_run_s` (30 min) n'est plus réutilisé.

Les indicateurs (`indicators`) sont recalculés à chaque lecture par le modèle Python à partir des arbres en base et des paramètres de l'estimation.

## Format binaire des arbres (`?format=bin`)

Petit-boutiste. En-tête de 32 octets :

| Octets | Type | Champ |
|---|---|---|
| 0-3 | `char[4]` | `SYLT` |
| 4-7 | `u32` | version (1) |
| 8-11 | `u32` | nombre d'arbres `n` |
| 12-15 | `u32` | réservé |
| 16-23 | `f64` | origine X (Lambert-93) |
| 24-31 | `f64` | origine Y (Lambert-93) |

Puis 8 colonnes consécutives de `n` valeurs : `id u32`, `x f32` (relatif à l'origine), `y f32` (relatif), `z_ground f32`, `height f32`, `crown_diameter_m f32`, `crown_area_m2 f32`, `regen u8`. Taille : `32 + 29·n` octets (≈ 1,4 Mo pour 50 000 arbres). Les coordonnées relatives gardent une précision centimétrique en `f32`.

## Terrain

Disponible dès l'étape MNT (avant la fin du traitement) ; 409 `not_ready` avant. `{xmin, ymax, step, width, height, z_min, z_max, encoding: "float32-le-base64", z}` : grille d'altitudes, ligne 0 au nord, valeurs aux centres de cellules (`x = xmin + (col + 0,5)·step`, `y = ymax − (ligne + 0,5)·step`). Pas de 2 m jusqu'à 50 ha, 5 m au-delà.

## WebSocket `/ws/estimations/{id}`

Messages JSON :

- `{"type": "progress", "stage": "file|emprise|telechargement|mnt|mns|mnh|detection|termine", "pct": 0-100}`
- `{"type": "terrain"}` : le MNT sous-échantillonné est disponible (`GET /estimations/{id}/terrain`) ; envoyé dès la fin du calcul du MNT, avant les arbres
- `{"type": "trees", "batch": {id, x, y, z_ground, height, crown_area_m2, crown_diameter_m, regen}}` (≤ 2 000 arbres, coordonnées Lambert-93 absolues)
- `{"type": "done", "summary": <EstimationOut>}` puis fermeture
- `{"type": "error", "code": "...", "message": "..."}` puis fermeture

Un client peut se connecter à tout moment : il reçoit l'état courant, tous les arbres déjà calculés, puis la suite en direct, **chaque arbre exactement une fois**. Mécanisme : le worker écrit chaque lot en base avant de le publier sur Redis ; le serveur s'abonne au canal, relit la base, puis relaie les lots en filtrant les identifiants déjà envoyés.
