# Ilana (nom de code Sylva) : plan de réalisation

Application web d'estimation indicative de parcelles forestières à partir du LiDAR HD IGN.
Ce document est la feuille de route vivante : chaque phase est mise à jour au démarrage, cochée à la fin, et les décisions prises y sont consignées.

## Architecture cible

```
apps/web       React + TS + Vite, MapLibre (2D), react-three-fiber (3D), TanStack Query, Zustand, Tailwind
apps/api       FastAPI, SQLAlchemy + GeoAlchemy2, REST + WebSocket          (module Python : api)
apps/worker    Pipeline géospatial + file de jobs RQ, CLI                     (module Python : worker)
packages/core  Code Python partagé : schémas Pydantic, modèle d'estimation    (module Python : sylva_core)
packages/geodata Clients des sources de données (API et worker)             (module Python : sylva_geodata)
packages/db    Modèle de données SQLAlchemy/GeoAlchemy2 + migrations Alembic (module Python : sylva_db)
shared/        Jeux de tests de parité Python/TS (JSON), configs essences
data/samples/  Jeu de données hors ligne (LAZ découpé + parcelle)
docs/          data-sources.md, notes techniques
```

Services Docker : `web`, `api`, `worker`, `db` (PostGIS), `redis`. Volume partagé `sylva-cache` monté en `/cache` dans api et worker.

Flux : web → `POST /estimations` → api insère un job en base et l'enfile dans Redis (RQ) → worker exécute le pipeline et publie la progression sur un canal pub/sub Redis `estimation:{id}` → api relaie sur `WS /ws/estimations/{id}` → web affiche les arbres au fil de l'eau.

## Décisions techniques

| Sujet | Choix | Justification |
|---|---|---|
| File de jobs | **RQ** (plutôt qu'arq) | Le pipeline est CPU-bound et synchrone (numpy/scipy/rasterio). RQ exécute chaque job dans un processus forké : isolation mémoire, pas de boucle asyncio à contourner avec des executors. arq brille pour des tâches I/O async, ce qui n'est pas notre cas. L'API n'a qu'à enfiler (opération très courte, faite dans un threadpool). La progression passe par le pub/sub Redis, indépendant de la file. |
| Gestion Python | **uv workspace** (un seul `uv.lock` à la racine) | Rapide, reproductible, trois paquets (api, worker, core) qui se partagent le code sans publication. |
| Gestion JS | **pnpm workspace** | Lockfile strict, rapide. Le module d'estimation TS vit dans `apps/web/src/estimation` (pas besoin d'un paquet séparé tant qu'il n'a qu'un consommateur). |
| Lecture LAZ | **laspy + lazrs** comme lecteur de référence ; PDAL optionnel | PDAL n'est pas installable par pip sans la bibliothèque native (échec CMake vérifié). laspy+lazrs s'installe partout en wheels, y compris en CI. Le lecteur est derrière une interface `PointCloudReader` ; un adaptateur PDAL pourra être ajouté (image conda) sans toucher au pipeline. |
| PostGIS | Image `imresamu/postgis:17-3.5` | L'image officielle `postgis/postgis` n'est publiée qu'en amd64 (vérifié) ; `imresamu/postgis` est le build multi-arch maintenu par un mainteneur du projet docker-postgis, mêmes scripts d'init. |
| Front en dev Docker | Serveur Vite dans le conteneur `web`, proxy `/api` et `/ws` vers `api` | Une seule origine côté navigateur, pas de CORS à gérer, rechargement à chaud. Build de production servi statiquement plus tard si besoin. |
| Migrations | Alembic (phase 4) | Standard avec SQLAlchemy. |
| Types TS | `openapi-typescript` depuis `openapi.json` exporté par l'API | Pas de runtime ajouté, types seulement. |
| Lint/format | ruff (lint + format) ; eslint + prettier ; `tsc --noEmit` | Demandé, un outil par langage. |
| Tailwind | v4 via le plugin Vite | Configuration minimale. |

## Phases

### Phase 0 — Socle
- [x] Dépôt git, `.gitignore`, `.editorconfig`, `.env.example`
- [x] uv workspace : `packages/core`, `apps/api`, `apps/worker`, config ruff + pytest à la racine
- [x] API minimale : `GET /health` (vérifie PostgreSQL et Redis), réglages par variables d'environnement
- [x] Worker minimal : processus RQ, job `ping`, squelette de CLI `python -m worker.cli`
- [x] Front minimal : Vite + React + TS + Tailwind + TanStack Query, page d'accueil en français qui affiche l'état des services
- [x] eslint, prettier, vitest
- [x] Dockerfiles + `docker-compose.yml` (web, api, worker, db, redis, volume cache) ; `docker compose up` fonctionne de bout en bout
- [x] CI GitHub Actions : lint + format + tests Python, lint + typecheck + tests + build front, build des images
- [x] README : démarrage en une commande

### Phase 1 — Données
- [x] Vérifier chaque source et endpoint (API Carto cadastre, cadastre Etalab, LiDAR HD : index des dalles + téléchargement, MNT/MNS/MNH dérivés éventuels, BD Forêt V2 WFS, WMTS ortho/plan/cadastre) → `docs/data-sources.md`
- [x] Client cadastre (recherche par référence, par point) derrière une interface
- [x] Client LiDAR HD : index des dalles, sélection par emprise + tampon 20 m, téléchargement, cache disque
- [x] Client BD Forêt (essence dominante de la parcelle)
- [x] Jeu d'exemple hors ligne `data/samples/` (LAZ réel découpé sur une parcelle landaise) + script de génération
- [x] Tests des clients avec réponses enregistrées (pas de réseau en CI)

### Phase 2 — Pipeline
- [x] Config YAML `apps/worker/config/pipeline.yaml` + essences
- [x] Emprise et découpe des points
- [x] MNT (classe 2, 0,5 m, interpolation des trous), MNS, MNH (lissage, pits)
- [x] Détection des cimes (fenêtre variable selon la hauteur), segmentation watershed
- [x] Attributs par arbre, découpe à la parcelle, lots de diffusion
- [x] MNT sous-échantillonné pour la 3D
- [x] CLI `python -m worker.cli process --parcel ... --out ...`
- [x] Tests sur MNH synthétique (≥ 90 % des arbres retrouvés), test de bout en bout sur l'échantillon

### Phase 3 — Estimation
- [x] Config par essence (hauteur→diamètre, cubage, table de production, prix) avec sources ou mention « placeholder » / « à calibrer »
- [x] Module Python pur `sylva_core.estimation`
- [x] Module TS pur `apps/web/src/estimation`
- [x] Cas de parité JSON partagés + tests des deux côtés
- [x] Indicateur de confiance

### Phase 4 — API, jobs, WebSocket
- [x] Modèles SQLAlchemy/GeoAlchemy2 + Alembic
- [x] Endpoints parcelles, estimations, arbres (format colonnes binaire), terrain, config
- [x] Enfilage RQ, cache par empreinte (géométrie + version pipeline)
- [x] WebSocket relayant le pub/sub
- [x] Export OpenAPI + génération des types TS

### Phase 5 — Carte 2D
- [x] MapLibre : ortho, plan, cadastre en surimpression
- [x] Recherche par référence cadastrale / adresse, clic, dessin de polygone
- [x] Panneau parcelle : surface, essence BD Forêt modifiable, bouton « Estimer »

### Phase 6 — Scène 3D
- [x] Terrain depuis le MNT, contour drapé
- [x] Arbres en InstancedMesh (résineux / feuillus), coloration hauteur/volume/valeur
- [x] Survol / clic → fiche arbre, caméra cadrée, ciel et lumière
- [x] Apparition progressive par lots WebSocket ; 50 000 arbres fluides

### Phase 7 — Résultats et paramètres
- [x] Indicateurs, histogramme des hauteurs, catégories de diamètre, fourchette de valeur
- [x] Curseurs (prix, prélèvement, essence, âge) avec recalcul instantané
- [x] Confiance + avertissement « estimation indicative »
- [x] Export CSV des arbres et résumé imprimable

### Phase 8 — Finitions
- [x] Erreurs : pas de couverture LiDAR, parcelle non forestière, parcelle trop grande (limite configurable, 200 ha par défaut)
- [x] États de chargement, performances, accessibilité, tablette

## Journal des décisions par phase

### Phase 0 — Socle (terminée)
- **TypeScript épinglé en `~6.0`** : TypeScript 7 est sorti, mais `typescript-eslint` 8.x ne supporte que `<6.1`. À revoir quand typescript-eslint suivra.
- **happy-dom au lieu de jsdom** pour vitest : jsdom 31 (via undici 8) exige Node ≥ 22.22 et plante sous Node 22.14. happy-dom fonctionne dès Node 20. Node 24 est fixé pour Docker et la CI (`.nvmrc`).
- **`/health`** vérifie PostGIS (`postgis_lib_version()`), Redis et la présence d'au moins un worker RQ ; répond toujours 200 avec `status: ok|degraded` pour que le front affiche un état lisible.
- **Front → API** : préfixe `/api` réécrit par le proxy Vite (l'API expose ses routes à la racine, comme dans la spécification) ; `/ws` relayé tel quel.
- Images Python : `python:3.12-slim` + uv, venv dans `/opt/venv` ; les sources sont montées en volume en développement (rechargement uvicorn). Le worker ne se recharge pas automatiquement : `docker compose restart worker` après modification.
- Vérifié : `docker compose up --build` → les 5 services démarrent, `/health` = ok (PostGIS 3.5.3, 1 worker), un job `ping` enfilé passe par Redis et est exécuté par le worker, page d'accueil rendue dans Chrome (bureau et tablette 768 px).

### Phase 1 — Données (terminée)
- **Nouveau paquet `packages/geodata` (`sylva_geodata`)** : les clients servent à la fois à l'API (recherche de parcelle, BD Forêt pour le panneau) et au worker (LiDAR). `sylva_core` reste pur, sans dépendance réseau.
- **Une interface + deux implémentations par source** (réseau / hors ligne) ; `SYLVA_OFFLINE=1` bascule toutes les fabriques (`make_*`) sur `data/samples/`.
- **Index LiDAR HD** : la couche WFS `IGNF_LIDAR-HD_METADONNEE:metadata` donne, par dalle, l'URL du nuage COPC et des MNT/MNS/MNH. Les deux chemins (nuage brut, rasters prêts) sont donc disponibles avec la même source.
- **Téléchargement de dalles entières** (115 Mo pour une dalle landaise) plutôt que lecture COPC partielle par `Range` : plus simple, réutilisable par les parcelles voisines. Optimisation possible plus tard.
- **Rasters IGN** : alignement sur la grille IGN (bords à .25/.75), blocs de 1 000 m (limite WMS-R 5 010 px), CRS forcé à EPSG:2154 (GeoTIFF renvoyé avec un datum incomplet).
- **Échantillon** : parcelle 400940000B0141 à Escource (2,43 ha, pin maritime pur, p90 MNH ≈ 16 m), choisie en balayant les parcelles entièrement incluses dans une dalle. La première parcelle testée (B0126) était une jeune plantation (p90 ≈ 9 m), peu représentative. 14 Mo versionnés dans git (LAZ 10,4 Mo).
- Pas de nuage synthétique : un échantillon réel est disponible. Les tests du pipeline (phase 2) utiliseront un MNH synthétique comme demandé.
- **Tests sans réseau** : réponses réelles enregistrées dans `packages/geodata/tests/fixtures/`, injectées via `httpx.MockTransport`.
- Cadastre Etalab vérifié mais non implémenté (API Carto suffit) ; documenté comme secours.

### Phase 2 — Pipeline (terminée)
- **Rastérisation en flux** : les points sont lus par blocs de 2 M et accumulés par cellule (somme/compte sol, max MNS) ; le nuage n'est jamais entièrement en mémoire (~60 M points pour 200 ha).
- **MNT** : moyenne des points sol par cellule, trous interpolés par TIN (LinearNDInterpolator) construit sur les seuls bords des trous, plus proche voisin au-delà. **Écart avec le MNT IGN : RMSE 4,8 cm** sur l'échantillon.
- **MNS** : max des classes 2-5 (bâtiments exclus), cellules vides comblées par le max des voisines (2 itérations) puis par le MNT.
- **MNH** : MNS − MNT écrêté à [0, 60 m], creux > 2 m sous la médiane 3×3 comblés, lissage gaussien σ = 0,5 m pour la détection ; la hauteur des arbres est lue sur le MNH **non lissé**. Corrélation avec le MNH IGN : 0,905 (écarts en bordure de houppiers).
- **Grille alignée sur celle de l'IGN** (bords à .25/.75) : comparaison pixel à pixel possible, et chemin « raster IGN » sans rééchantillonnage.
- **Détection** : maxima locaux à fenêtre circulaire dont le rayon dépend de la hauteur du pixel (`a + b·h`, par groupe résineux/feuillus) ; plateaux réduits à un pixel. Détection dès 2 m ; les arbres de 2 à 5 m sont marqués `regen` et exclus des comptages d'arbres.
- **Segmentation** : watershed sur −MNH lissé, masque ≥ 2 m, puis exclusion des pixels < 0,5 × hauteur de la cime.
- **Traitement par blocs** de 200 m avec 12 m de recouvrement : chaque bloc produit ses arbres et les diffuse aussitôt (lots ≤ 2 000) ; seules les cimes du cœur de bloc sont gardées (pas de doublon).
- **Deux sources** : `cloud` (référence) et `raster` (MNT/MNS IGN). Sur l'échantillon : 1 102 contre 978 arbres (−11 %).
- **Résultat échantillon** (Escource, 2,43 ha) : 1 102 arbres, 454 tiges/ha, hauteur moyenne 15,8 m, max 20,6 m, couvert 75 %, houppier médian 4,3 m ; < 1 s de calcul. Contrôle visuel du recouvrement cimes/houppiers satisfaisant.
- **Tests synthétiques** : rappel et précision de 100 % sur grilles de 6 m et 4,5 m ; 93 % avec 0,5 m de bruit.
- **Limite connue** : peuplements très serrés. Rappel 67 % à 3,5 m d'espacement, 46 % à 3 m (précision 100 %) : les cimes trop proches fusionnent. Cela concerne les jeunes peuplements non éclaircis (> 1 000 tiges/ha). À intégrer dans l'indicateur de confiance (phase 3) et à calibrer (coefficients `window` marqués placeholder).
- Erreurs métier typées (`ParcelTooLargeError`, `NoLidarCoverageError`, `NoGroundPointsError`) avec un code stable pour l'API.
- CLI : `python -m worker.cli process --parcel <geojson | IDU | INSEE:SECTION:NUMERO> --out DIR [--offline] [--source cloud|raster]` → `trees.csv`, `dtm.tif`, `chm.tif`, `terrain.npz`, `summary.json`.

### Phase 3 — Estimation (terminée)
- **Config unique `shared/config/species.yaml`** (7 essences : pin maritime, pin sylvestre, Douglas, autres résineux, chêne, hêtre, autres feuillus) lue par Python et par les tests TS ; l'API la servira au front (`GET /config/species`). Chaque coefficient est commenté « placeholder / à calibrer » ; `calibration_status: a_calibrer` est exposé dans chaque résultat pour l'interface.
- **Correspondance BD Forêt → essence** établie sur les valeurs réellement observées (relevé WFS sur 4 régions). Mes premières valeurs écrites de mémoire étaient en partie fausses (`Autre pin` au lieu de `Pin autre`) ; `Mixte`, `NC`, `NR` restent sans correspondance (choix utilisateur).
- **Modèles** : diamètre `power` (a·h^b·houppier^c) ou `linear` ; volume par coefficient de forme ; fertilité par courbe Chapman-Richards normalisée à l'âge de référence → classe la plus proche → accroissement de la table ; sans âge, classe par défaut + motif `no_age`.
- **H0** = moyenne des hauteurs des 100 plus gros diamètres à l'hectare, départage explicite (hauteur puis rang).
- **Valeur** par catégorie de diamètre en fourchette basse/centrale/haute ; facteur de prix global et surcharges par catégorie ; récolte = taux de prélèvement × volume et valeur (proportionnel, simple).
- **Confiance** : score 3 − pénalités (feuillus −2, > 1 000 tiges/ha −1 [limite de détection mesurée en phase 2], CV des hauteurs > 0,30 −1 [plusieurs étages], < 30 arbres −1). Résineux régulier → élevée ; feuillu dense → faible. Motifs renvoyés avec messages en français.
- **Parité** : implémentation Python en boucles simples (pas de numpy) pour être ligne à ligne identique au TS ; arrondis `floor(x + 0.5)`, carrés `q * q`. 8 cas partagés (`shared/estimation-cases/`, dont les 1 102 arbres réels d'Escource, un cas d'égalités de diamètre et une essence de test en modèle linéaire), sorties calculées par Python, recalculées en TS avec tolérance relative 1e-9. Un test Python vérifie que les cas sont à jour avec le code et la config. Vérifié par mutation : une erreur de départage de H0 ou de prix fait échouer la parité.
- Escource (pin maritime, sans âge) : 195 m³/ha, G = 26,4 m²/ha, diamètre moyen 26,6 cm, H0 17,9 m, valeur centrale ≈ 6 300 €/ha (fourchette 4 700 – 7 900 €/ha), confiance élevée. Ordres de grandeur plausibles pour un pin maritime d'une trentaine d'années, **non validés** sur le terrain.
- Recalcul TS de 50 000 arbres < 50 ms (test).
- Limite connue : une valeur de diamètre tombant à 1 ulp d'une borne de catégorie pourrait être classée différemment entre Python et JS (`pow` non identique au bit près). Probabilité négligeable ; la tolérance ne couvre pas ce cas.

### Phase 4 — API, jobs, WebSocket (terminée)
- **Run / estimation** : le run (résultat du pipeline) est l'unité de cache, l'estimation (demande utilisateur) pointe vers un run avec ses paramètres. Clé de cache = géométrie normalisée au cm + version du pipeline + source + **groupe d'essence** (il change la fenêtre de détection ; prix, âge ou essence du même groupe ne relancent rien).
- **Nouveau paquet `packages/db`** (modèles + Alembic) partagé par l'API et le worker. Arbres en base avec colonnes numériques + `geom` calculée (`GENERATED … STORED`) et index GiST ; insertion par `COPY`. Migrations appliquées au démarrage de l'API. GeoAlchemy2 crée lui-même l'index spatial des colonnes géométriques : l'index généré en double par l'autogénération a été retiré.
- **WebSocket sans perte ni doublon** : le worker écrit chaque lot en base puis publie ; le serveur s'abonne, relit la base, relaie en filtrant par identifiant. Testé avec un client connecté avant le traitement (chaque arbre reçu exactement une fois) et après (rejeu complet).
- **Indicateurs recalculés à la lecture** par le modèle Python (pas de stockage) : toujours cohérents avec la config courante. À mettre en cache si cela devient lent sur de grandes parcelles.
- **Format binaire des arbres** (`SYLT` v1, coordonnées relatives en f32) documenté dans `docs/api.md`.
- **Limite de surface unique** dans `shared/config/limits.yaml`, lue par l'API (refus 422 avant mise en file) et le worker.
- **Erreurs** : `{detail: {code, message}}`, codes stables, messages en français ; erreurs du pipeline stockées sur le run et renvoyées par le WebSocket.
- **Tests d'API sur une vraie PostGIS** (base `sylva_test` créée à la volée, port 5433 exposé par compose) ; ignorés si la base est absente, sauf en CI (`SYLVA_REQUIRE_DB=1`, service `postgis/postgis`).
- **OpenAPI → TypeScript** : `python -m api.export_openapi` puis `pnpm --filter web gen:api` (openapi-typescript) ; la CI vérifie que les fichiers générés et les cas de parité sont à jour. Les événements WebSocket (hors OpenAPI) sont typés à la main dans `apps/web/src/api/client.ts`.
- **Vérifié en réel dans Docker** (réseau, via le proxy Vite) : parcelle d'Escource, téléchargement de la dalle IGN (≈ 43 s), pipeline (≈ 6 s), 3 lots / 1 103 arbres uniques reçus ; seconde demande servie par le cache instantanément.
- À améliorer (phase 8) : progression du téléchargement (aujourd'hui une seule étape de 43 s) ; lecture COPC partielle au lieu de la dalle entière.

### Phase 5 — Carte 2D (terminée)
- **Direction visuelle revue** : le socle de la phase 0 (fond crème, titre à empattements, accent vert) relevait du cliché. La carte est le produit ; l'interface s'efface autour. Palette prise dans la forêt landaise : ombre du pin `#14251c`, lichen `#e9eee6` (panneaux, froid), **résine `#f0a92b` comme unique accent** (parcelle choisie, action principale, choisie parce qu'elle tranche sur la photo aérienne verte), mousse, écorce pour les erreurs. Une seule famille, Atkinson Hyperlegible Next (lisibilité pour un public non technicien), auto-hébergée via fontsource (aucun appel à Google Fonts). Chiffres tabulaires pour les surfaces.
- **Élément fort unique** : tout ce qui est hors de la zone choisie est assombri (masque inversé), la parcelle ressort sur n'importe quel fond. Le cadastre IGN, orange vif dans ses deux styles, est désaturé côté MapLibre pour ne pas concurrencer la résine.
- **Mise en page** : carte plein écran, panneau de 380 px à gauche sur ordinateur, panneau bas sur tablette et mobile (la carte reste au-dessus).
- **Sélection** : recherche commune/adresse (géocodage Géoplateforme via l'API) puis section + numéro ; ou référence saisie directement (« 40094 B 141 » ou identifiant à 14 caractères) ; ou clic sur la carte (à partir du zoom 14, sinon message) ; ou **dessin** maison (clic par sommet, fermeture par clic sur le premier point / double-clic / Entrée, Retour arrière, Échap, refus des contours qui se croisent). Pas de dépendance de dessin : quelques dizaines de lignes suffisent.
- **Panneau parcelle** : surface géométrique (calcul sphérique côté client, < 0,5 % d'écart avec le Lambert-93, vérifié sur l'échantillon) et surface cadastrale, peuplement et composition BD Forêt, alerte « zone surtout non boisée », essence pré-remplie par la BD Forêt (modifiable), âge facultatif, refus au-delà de la limite de surface, bouton « Estimer cette parcelle ». Suivi de l'estimation par WebSocket (étape en français, barre, nombre d'arbres), puis résumé (arbres, volume, fourchette de valeur) en attendant la phase 7.
- **Cadastre de secours** : API Carto a renvoyé une erreur 500 pendant les essais. Ajout d'un secours automatique et journalisé sur le WFS Géoplateforme (mêmes attributs), et messages d'indisponibilité en langage clair (le détail technique reste dans les journaux). Documenté dans `docs/data-sources.md`.
- **Bugs trouvés au navigateur, invisibles dans les tests unitaires** :
  1. carte de 0 px de haut : la feuille de style MapLibre impose `position: relative` à l'élément de la carte et annulait `absolute inset-0` → conteneur positionné séparé ;
  2. web worker MapLibre 6 introuvable après pré-empaquetage Vite → `setWorkerUrl` avec l'URL `?url` du fichier worker ;
  3. sélection parfois non dessinée : `isStyleLoaded()` vaut `false` pendant le chargement de tuiles et l'événement `load` ne revient pas → test sur l'existence des sources.
- **Vérification navigateur** : `pnpm --filter web e2e` pilote le Chrome installé via playwright-core (aucun navigateur téléchargé) sur la pile Docker : recherche, estimation (1 103 arbres), clic sur une parcelle voisine, dessin, captures bureau / tablette / mobile, échec si erreur console. Hors CI (réseau et Chrome requis). L'extension Chrome de l'environnement ne répondait pas.
- Tests composants (Testing Library + happy-dom, carte simulée) : parcours recherche → parcelle → BD Forêt → estimation → WebSocket simulé, erreurs serveur, zone trop grande, zone non boisée.
- À traiter plus tard : paquet JS de plus de 500 ko (MapLibre ; Three.js s'y ajoutera) → découpage en phase 8.

### Phase 6 — Scène 3D (terminée)
- **Terrain diffusé avant les arbres** : le worker enregistre le MNT dès sa fin de calcul et publie `{"type": "terrain"}` ; `GET /terrain` répond dès cet instant (409 avant). Séquence réelle observée : `mnt → mns → terrain → mnh → detection → trees → trees → done`. Le sol et le contour apparaissent d'abord, puis les arbres poussent dessus.
- **Une seule connexion WebSocket** (`EstimationSession`) alimente un tampon d'arbres hors de React (`TreeBuffer`, tableaux typés extensibles, coordonnées relatives au centre de la parcelle pour garder le centimètre en float32) et le store de session ; panneau et scène lisent ce store.
- **Un seul `InstancedMesh`** (un appel de dessin) : cône + tronc pour les résineux, houppier arrondi + tronc pour les feuillus (≈ 50 triangles, couleurs de sommets : tronc brun, houppier teinté par la couleur d'instance). Matrices écrites directement dans le tampon d'instances, **uniquement pour les nouveaux arbres** de chaque lot ; rotation pseudo-aléatoire stable par arbre.
- **Couleur** : hauteur, volume ou valeur (volume et valeur calculés par le modèle TS sur les arbres reçus), rampe paille → vert de pin → vert profond, bornes aux 2e/98e centiles, légende chiffrée. Arbre survolé ou épinglé en résine.
- **Survol / clic** : fiche (hauteur, largeur de houppier, diamètre, volume et valeur estimés) au survol, épinglée au clic ; lancers de rayon limités à 25/s.
- **Terrain** maillé depuis le MNT sous-échantillonné, sombre hors de la parcelle (même logique que le masque 2D) ; contour drapé (interpolation bilinéaire, densifié tous les 2 m). Ciel, brouillard, lumière hémisphérique + soleil, pas d'ombres portées (coût). Rendu à la demande (`frameloop="demand"`) : aucun calcul GPU quand rien ne bouge.
- **Bascule Carte / Vue 3D** ; la carte reste montée (position conservée). Scène et Three.js chargés à la demande (paquet séparé de 980 ko).
- **Mesures** (`pnpm --filter web perf3d`, GPU réel Apple M4 via Chrome sans interface, 2880×1800, rotation continue, mode `?demo3d=N`) : **60 img/s à 50 000, 100 000 et 200 000 arbres** (plafond de l'écran) ; fiche affichée 30 à 50 ms après le survol (aller-retour du pilote compris). Cible du cahier des charges (50 000 à 60 img/s) atteinte avec une marge ×4. Mesure faite sur une seule machine : à confirmer sur un portable moins puissant.
- **Défaut trouvé à la mesure** : pendant la diffusion, chaque lot relançait l'estimation et les couleurs sur *tous* les arbres (coût total quadratique : 8,8 s pour 200 000 arbres). Recalculs complets limités à un tous les 250 ms → 4,9 s (le débit nominal de la démonstration).
- **Erreurs de mesure corrigées en route** : une première mesure du survol visait la carte MapLibre (deux canevas sur la page) ; une autre mesurait les images par seconde pendant la diffusion. Les chiffres ci-dessus sont ceux des mesures corrigées.
- **Fiabilité des sources** : nouvelle erreur passagère IGN (WFS BD Forêt). Tous les clients JSON refont un essai sur 5xx / réponse illisible. Le scénario navigateur classe désormais les échecs de chargement : tuiles IGN absentes et sources IGN indisponibles (502 de l'API avec message clair) sont signalées sans faire échouer le scénario ; tout le reste le fait échouer.
- Tests : tampon d'arbres, couleurs, terrain (décodage, interpolation), géométries, limitation des recalculs ; parcours panneau → WebSocket → tampon 3D.

### Phase 7 — Résultats, réglages, exports (terminée)
- **Ordre du panneau** pensé pour un propriétaire : fourchette de valeur en tête (valeur centrale et par hectare, récolte si un taux est choisi), puis confiance (niveau, motifs, rappel « coefficients à calibrer »), indicateurs (arbres et tiges/ha, hauteur moyenne, H0, diamètre moyen, surface terrière, volume et volume/ha, accroissement avec classe de fertilité ou « classe par défaut »), histogramme des hauteurs, volume par catégorie de diamètre, réglages, exports. Montants arrondis à la centaine (au millier au-delà de 100 000 €) : une précision à l'euro serait trompeuse.
- **Recalcul instantané** côté client par le modèle TS (le même que Python, parité vérifiée) : essence, âge, facteur de prix (50 à 200 % des barèmes), barèmes bas/central/haut éditables par catégorie, taux de prélèvement. Mesuré dans Chrome : prix ×1,5 → valeur mise à jour en ~20 ms (1 103 arbres).
- **Changement de groupe d'essence** : passer de résineux à feuillus change la fenêtre de détection des cimes. Le panneau le dit et propose « Relancer le repérage » (nouvelle estimation, nouveau run via le cache par groupe) au lieu de laisser croire que le comptage reste valable.
- **Graphiques** (règles dataviz) : une seule série chacun, donc pas de légende (le titre nomme la série) ; couleur des marques `#2f7a4f` choisie avec le validateur (le vert mousse de l'interface échouait au plancher de saturation et se lisait gris) ; colonnes ≤ 24 px, 2 px d'écart, extrémité arrondie 4 px, base carrée, grille d'un trait clair ; infobulle au survol et au clavier ; tableau « Voir le tableau » pour chaque graphique. Les classes de hauteur vides en tête sont retirées de l'axe.
- **Export CSV** pour tableur français : séparateur `;`, virgule décimale, BOM UTF-8 (accents dans Excel), avertissement en première ligne ; colonnes : numéro, coordonnées Lambert-93, altitude du sol, hauteur, largeur de houppier, régénération, diamètre, volume, catégorie, valeur centrale.
- **Résumé imprimable** : feuille de style d'impression, seul le résumé est imprimé ; avertissement encadré en tête, valeur, confiance, indicateurs, tableau par catégorie, hypothèses (essence, âge, prix, date et densité du LiDAR, sources et licence). Vérifié en générant le PDF avec Chrome.
- Panneau élargi à 420 px quand des résultats sont affichés.
- Tests : CSV (format exact), graduations, panneau de résultats sur la vraie config des essences (prix ×2 → valeur ×2, récolte, bandeau de groupe, export, impression), parcours complet panneau → WebSocket → résultats. Nouveau scénario navigateur `e2e:results`.
- Écarts relevés en route : une attente de test erronée (« confiance faible » au lieu de « moyenne » pour 3 arbres : l'erreur était dans le test, pas dans le modèle) ; un faux défaut de mise en page que j'ai cru voir sur une capture et que la mesure des styles calculés a démenti.
- Non fait : histogramme dans le résumé imprimé (tableaux seulement) ; mode sombre (l'interface n'en a pas).

### Phase 8 — Finitions (terminée)
- **Lecture COPC par emprise** : 0,22 s au lieu de 1,0 s pour une parcelle de 2,4 ha sur une dalle de 25 M de points, mémoire bornée (blocs de 500 m, intervalles semi-ouverts pour ne compter aucun point deux fois). Test d'égalité stricte avec la lecture complète (exécuté quand la dalle est en cache local, sinon chemin non COPC seul ; la CI n'a pas la dalle).
- **Progression du téléchargement** (octets reçus) : l'étape « téléchargement » n'est plus figée ~40 s. Défauts corrigés au passage : un téléchargement incomplet laissait un `.part` ; deux workers auraient écrit le même fichier temporaire.
- **Erreurs à l'écran** (vérifiées dans Chrome, `e2e:errors`) :
  - zone trop grande (> 200 ha, `shared/config/limits.yaml`) : message et bouton désactivé avant envoi, refus 422 côté API ;
  - pas de couverture LiDAR (zone dessinée en mer) : message, consigne, retour automatique à la carte ;
  - parcelle non boisée ou coupée : avertissement BD Forêt avant calcul ; après calcul, « Aucun arbre de plus de 5 m repéré » (avec la régénération éventuelle) ou « Zone peu boisée » si le couvert est < 20 %. Le calcul n'est pas bloqué : la BD Forêt peut être plus ancienne que le LiDAR.
  - Chaque code d'erreur du serveur a sa consigne (« que faire ») dans l'interface.
- **Découpage du code** (Rolldown `codeSplitting`) : application 57 ko, React 256 ko, MapLibre 1,06 Mo, Three.js 963 ko chargé seulement avec la vue 3D. Premier essai raté et corrigé : des motifs trop larges classaient React dans le paquet Three.js (avec pnpm, les chemins contiennent les noms des dépendances pairs), ce qui faisait précharger Three.js dès l'accueil ; motifs ancrés sur le nom du paquet. Construction de production vérifiée (`vite preview`, 3D à 60 img/s).
- **Accessibilité** (`e2e:a11y`, axe-core WCAG 2.1 A/AA) : 0 violation sur accueil, parcelle et résultats après 3 corrections (lien d'attribution distingué par la seule couleur ; carte masquée derrière la 3D encore atteignable au clavier → `inert` ; `aria-label` sans rôle sur la scène 3D). La scène 3D reste un contenu souris/toucher : ses informations sont toutes dans le panneau et l'export CSV, ce que dit son libellé accessible.
- **Tablette** : en portrait, la barre de vue chevauchait les commandes 3D et le panneau latéral laissait 400 px à la scène. Panneau latéral seulement à partir de 1 024 px ; en dessous, carte/3D en haut et panneau en bas ; barres d'outils placées par requête de conteneur. Vérifié au toucher (fiche d'arbre épinglée, réglages accessibles), sans erreur.

### Design system Ilana (après la phase 8)
- **Source** : l'export du design system Ilana est copié tel quel dans `apps/web/src/design-system/` (`tokens.css`, `tokens.json`, `README.md`, logos). Ne pas modifier ces fichiers à la main : remplacer la copie lors d'une nouvelle version.
- **Nom** : l'interface, le titre de page, le résumé imprimé et l'export CSV disent « Ilana ». « Sylva » reste le nom de code interne (paquets Python, base, Redis, en-tête HTTP), ce qui évite un renommage coûteux sans effet visible.
- **Branchement Tailwind** : `@theme inline` expose les tokens sémantiques en utilitaires (`bg-surface`, `text-ink`, `border-line-strong`, `bg-brand`…) ; les rayons et ombres d'Ilana portent les mêmes noms que ceux de Tailwind (`rounded-md` = 10 px, `shadow-md`). Toutes les anciennes couleurs (ombre, lichen, résine, mousse, écorce, pin) ont disparu du code.
- **Correspondances** : bouton principal et éléments actifs en `brand` ; champs sur `surface-sunken` avec bordure `line-strong` (3:1) ; barres d'outils flottantes en `surface-raised` + `shadow-md` ; focus 2 px `focus-ring` ; erreurs en `danger` ; confiance en `success` / `warning` / `danger`, toujours avec libellé ; valeur principale au style `kpi` ; titres de panneau en Nunito 800.
- **Graphiques** : histogramme des hauteurs en `canopy-4` (lien avec la rampe de la 3D) ; volumes par catégorie et parts BD Forêt en `resin` (signal chaud des graphiques).
- **3D** : fond et brouillard `night`, rampe de hauteur `canopy-5` (bas, sombre) → `canopy-1` (haut, clair), arbre survolé et contour en résine du thème sombre (lisible sur `night`). Ciel supprimé.
- **Carte** : contour de parcelle en résine claire (`#e89a55`, visible sur l'orthophoto, où le vert `accent` se perdrait dans la forêt), masque extérieur `night`.
- **Polices** : Nunito 800 et Manrope (variable) servies par fontsource plutôt que Google Fonts : aucune requête vers un tiers, fonctionne hors ligne.
- **Ton** : tutoiement dans l'interface, y compris les messages d'erreur de l'API ; les exports (CSV, résumé imprimé) n'interpellent pas le lecteur. Plus de tiret cadratin dans les textes.
- **Logo** : `ilana-logo.svg` dans l'en-tête ; favicon = signe monochrome en vert sapin (règle « sous 48 px »).
- **Thème sombre** : les tokens existent, l'interface ne l'active pas encore (la carte IGN reste claire). Non fait.
- **Défaut corrigé au passage** (existait avant) : changer d'essence vers un autre groupe (pin → chêne) faisait disparaître les arbres de la 3D, car le maillage d'instances était recréé sans réécrire matrices ni couleurs. Le composant est remonté quand le groupe change ; vérifié par capture avant/après.
- Vérifié : 57 tests TS, 91 tests Python, quatre scénarios Chrome sans erreur, axe-core 0 violation sur accueil, parcelle et résultats.

### Page d'accueil et « Mes parcelles »
- **Deux pages, sans routeur** : `/` (accueil) et `/carte` (application), choisies dans `main.tsx` par chargement à la demande. L'accueil pèse 37 ko (dont 25 ko de données d'arbres) et ne charge ni MapLibre ni Three.js. `/carte?q=40094 B 141` affiche directement la parcelle (l'adresse est ensuite nettoyée) ; `/carte?vue=mes-parcelles` ouvre la liste.
- **Accueil** : titre, recherche qui mène à la carte, lien d'exemple. L'illustration montre les **vrais houppiers** de la parcelle d'exemple (1 102 arbres, `worker.tools.make_landing_data` depuis le jeu hors ligne), vus du ciel et percés de leur cime comme le logo. Une seule animation : apparition du nord au sud derrière une ligne de balayage (supprimée si l'utilisateur réduit les animations). Survol : hauteur et houppier de l'arbre. Puis « Comment ça marche » (étapes numérotées, car c'est une suite), « Ce que tu obtiens » (capture réelle de l'application), « Mes parcelles », limites de l'estimation et sources ; avertissement en pied de page. Images = captures des scénarios navigateur (`public/landing/`).
- **Mes parcelles** : gardées dans le navigateur (`localStorage`, clé `ilana:mes-parcelles`). C'est l'option la plus simple qui tient sans comptes utilisateurs ; une liste partagée entre appareils demanderait des comptes côté API. Chaque entrée garde la zone, les réglages et un instantané des chiffres au moment de l'ajout.
  - Clé : IDU pour une parcelle, empreinte du contour pour une zone dessinée : rouvrir puis réajouter met à jour l'entrée au lieu de la dupliquer. « À jour » se juge sur les chiffres, car rouvrir crée une nouvelle estimation (même traitement, en cache).
  - Total : surfaces, arbres, volumes, accroissement (m³/an) et fourchettes. Les bornes s'additionnent entre elles : l'incertitude vient surtout des coefficients et des prix, communs à toutes les parcelles, donc elle ne se compense pas. La confiance du total est celle de la parcelle la moins sûre.
  - Actions : ajouter ou mettre à jour depuis les résultats, rouvrir (zone, réglages, résultats repris du cache), retirer, exporter le total en CSV (avertissement en tête). Les parcelles gardées sont tracées en tirets clairs sur la carte.
- **Défaut corrigé** : l'entrée découpée chargeait la feuille de style de MapLibre après la nôtre, ce qui annulait nos réglages des commandes de carte (dont le soulignement du lien IGN, relevé par axe-core). Sélecteurs rendus plus spécifiques.
- Vérifié : 61 tests TS, scénario `e2e:portfolio` (accueil, mobile sans défilement horizontal, images chargées, ajout de deux parcelles, total égal à la somme, CSV, persistance après rechargement, réouverture, retrait), les quatre autres scénarios, axe-core sans violation sur cinq écrans.

### Refonte de l'interface (maquette Claude Design « Ilana, refonte du site »)
- **Source** : la maquette du canevas Claude Design (neuf écrans : accueil, six écrans d'application, deux écrans téléphone), reportée dans le code écran par écran.
- **Barre du haut unique** : logo, recherche, « Mes parcelles ». La recherche accepte « 40094 B 141 », l'identifiant à 14 caractères, et maintenant « Escource B 141 » (`parseCommuneRef`, testé) : la commune est géocodée et la parcelle proposée en suggestion. Le second formulaire section / numéro disparaît. Suggestions groupées (parcelle, communes, adresses), au clavier (flèches, Entrée, Échap, `aria-activedescendant`).
- **Panneau qui suit le parcours** : étapes Trouver, Vérifier, Estimer ; état vide avec les trois façons de choisir et les parcelles gardées ; fiche de la parcelle ; bouton principal fixé en bas du panneau (`form=`), au même endroit à chaque étape.
- **Calcul en direct** : compteur d'arbres, barre d'avancement, étapes nommées (regroupant celles du serveur), emplacement de la valeur ; « Annuler » ne fait qu'arrêter le suivi (le calcul continue et reste en cache) ; après une erreur, « Revenir à la zone ».
- **Résultats** : valeur et confiance toujours visibles en tête ; trois onglets (Synthèse : indicateurs et confiance ; Peuplement : histogramme, essence, âge ; Valeur et prix : prix, catégories, barèmes, récolte), onglets au clavier ; exports en pied. « Ajouter l'âge » mène au champ.
- **Une barre de vue** : Photo, Plan, 3D (désactivée sans estimation ou après une erreur), Dessiner, au même endroit sur la carte et la 3D. Couleur des arbres et recentrage en haut à droite de la 3D ; fiche d'arbre claire ; aide de navigation.
- **Mes parcelles** : un écran à part entière (total, tableau avec ligne de total, export, ajout), la carte restant affichée à côté (la carte suit les changements de taille de son conteneur, `ResizeObserver`).
- **Téléphone et tablette** (< 1 024 px) : panneau en feuille au-dessus de la carte, agrandissable ; la carte cadre la parcelle au-dessus de la feuille.
- **Accueil** : la carte d'exemple et le résultat chiffré sont **recalculés en direct** par le modèle de l'application sur les vrais arbres de l'exemple, avec la configuration de l'API (rien de figé dans la page ; image de repli si l'API ne répond pas). Questions fréquentes, appel final, avertissement en pied. Le bloc « Mes parcelles » montre le vrai total de l'utilisateur s'il en a.
- Vérifié : 65 tests TS, cinq scénarios Chrome sans erreur (dont le parcours accueil, Mes parcelles, rechargement, réouverture), axe-core sans violation sur cinq écrans, construction de production.

## Bilan et suite

Tout tourne avec `docker compose up` ; vérifié à chaque phase par les tests (91 Python, 57 TypeScript) et par quatre scénarios dans un vrai Chrome.

Ce qui reste ouvert, par ordre d'importance :
1. **Calibrer les coefficients** (diamètre, volume, accroissement, prix) avec des mesures de terrain : ce sont aujourd'hui des valeurs de départ, signalées comme telles partout. C'est la limite principale de l'outil.
2. **Calibrer la détection** des cimes (fenêtres par groupe d'essence) sur des inventaires réels ; limite connue sous ~3,5 m d'espacement (peuplements jeunes et denses).
3. **Faire tourner la CI** sur GitHub : le workflow est écrit mais n'a jamais été exécuté (pas de dépôt distant).
4. Mesurer la fluidité 3D sur un portable moins puissant que celui de développement (Apple M4).
5. Étendre aux autres essences au-delà du pilote landais (correspondances BD Forêt déjà prêtes, coefficients à établir).
