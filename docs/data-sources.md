# Sources de données

Toutes les sources ont été **vérifiées le 20/11/2026** par des appels réels (curl et clients Python du paquet `sylva_geodata`). Chaque source est isolée derrière une interface (`Protocol`) avec une implémentation réseau et une implémentation hors ligne qui lit `data/samples/`. Les URL de base sont configurables par variables d'environnement (`SYLVA_*`, voir `.env.example`).

Licence de l'ensemble : **Licence Ouverte Etalab 2.0** (IGN, DGFiP). Mention à afficher : « Sources : IGN (LiDAR HD, BD Forêt V2, Parcellaire Express), DGFiP ».

Aucune clé d'API n'est nécessaire pour ces services.

## Récapitulatif

| Besoin | Service | Module | Statut |
|---|---|---|---|
| Parcelle par référence / par point | API Carto IGN, module cadastre | `sylva_geodata.cadastre` | ✅ OK |
| Parcelle (secours automatique) | WFS Géoplateforme `CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle` | `sylva_geodata.cadastre` | ✅ OK, attributs identiques à API Carto |
| Parcelle (alternative, par commune) | Cadastre Etalab (bundler) | — (non utilisé) | ✅ OK |
| Index des dalles LiDAR HD | WFS Géoplateforme `IGNF_LIDAR-HD_METADONNEE:metadata` | `sylva_geodata.lidar` | ✅ OK |
| Nuage de points classé (LAZ/COPC) | Téléchargement Géoplateforme (URL donnée par l'index) | `sylva_geodata.lidar` | ✅ OK, `Range` supporté |
| MNT / MNS / MNH 0,5 m prêts à l'emploi | WMS-R Géoplateforme | `sylva_geodata.lidar` | ✅ OK |
| Essence / type de peuplement | WFS Géoplateforme `LANDCOVER.FORESTINVENTORY.V2:formation_vegetale` | `sylva_geodata.bdforet` | ✅ OK |
| Recherche d'adresse / commune / parcelle | Géocodage Géoplateforme | `sylva_geodata.geocoding` | ✅ OK |
| Fonds de carte | WMTS Géoplateforme | front (MapLibre) | ✅ OK, CORS `*` |
| Prix du bois | Aucune API fiable | config versionnée (phase 3) | — |

## Cadastre — API Carto (module cadastre)

- Base : `https://apicarto.ign.fr/api/cadastre/parcelle`
- Par référence : `?code_insee=40094&section=0B&numero=0141`
- Par point : `?geom={"type":"Point","coordinates":[lon,lat]}` (GeoJSON encodé dans l'URL, WGS84)
- Réponse : GeoJSON `FeatureCollection` en WGS84, `MultiPolygon`. Attributs utiles : `idu` (14 caractères), `code_insee`, `section`, `numero`, `nom_com`, `contenance` (m², surface cadastrale déclarée).

Pièges constatés :
- **La section est stockée sur 2 caractères complétés par des zéros** (`0B`, pas `B`) et le numéro sur 4 chiffres (`0141`). Une requête avec `section=B` ne renvoie rien. Le client normalise (`normalize_section`, `normalize_numero`).
- La `contenance` cadastrale diffère de la surface géométrique calculée en Lambert-93 : 24 200 m² déclarés contre 24 300 m² calculés pour la parcelle d'exemple ; écarts de −0,6 % à +1,9 % mesurés sur 4 autres parcelles d'Escource. On utilise la **surface géométrique** pour les calculs à l'hectare et on affiche la contenance à titre informatif.

**Incident constaté le 20/11/2026 (≈ 22 h 30)** : API Carto a renvoyé `500 Internal Server Error` sur une requête valide, puis a de nouveau répondu normalement quelques secondes plus tard. Comme le cadastre est le point d'entrée de l'application, un **secours automatique** a été ajouté : la couche WFS Géoplateforme `CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle` porte exactement les mêmes attributs (`idu`, `code_insee`, `section`, `numero`, `nom_com`, `contenance`). `FallbackCadastre` interroge API Carto, bascule sur le WFS en cas d'erreur et **journalise chaque bascule** (niveau WARNING). Par référence : `CQL_FILTER=code_insee='40094' AND section='0B' AND numero='0141'` ; par point : BBOX minuscule autour du point (axes lat, lon en EPSG:4326 / WFS 2.0) puis filtrage « le polygone contient le point » (la BBOX renvoie aussi les parcelles voisines).

**Second incident (20/11/2026, ≈ 23 h)** : le WFS BD Forêt a renvoyé une réponse non JSON sur une requête valide ; 12 requêtes identiques ont ensuite toutes réussi. Depuis, **tous les clients JSON (cadastre, BD Forêt, index LiDAR, géocodage) refont un essai** après 0,5 s en cas d'erreur 5xx ou de réponse illisible (`sylva_geodata.http.get_json`) ; les erreurs 4xx ne sont pas réessayées. Si le second essai échoue, l'API renvoie un message clair (502 `source_unavailable`) et l'interface affiche « indisponible ».

Alternative non utilisée : cadastre Etalab, `https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/{insee}/geojson/parcelles` (toute la commune, ~0,5 Mo pour Escource). Utile en secours si API Carto tombe ; non implémenté pour l'instant (option la plus simple d'abord).

## LiDAR HD — index des dalles

- WFS : `https://data.geopf.fr/wfs/ows`, couche `IGNF_LIDAR-HD_METADONNEE:metadata`
- Requête par emprise en Lambert-93 : `BBOX=xmin,ymin,xmax,ymax,urn:ogc:def:crs:EPSG::2154` + `SRSNAME=EPSG:2154`
- Une entité par dalle de 1 km × 1 km. Attributs :
  - `coordonnees_nw` = `"0376-6353"` : **coin nord-ouest** en km (la dalle couvre x ∈ [376 000, 377 000], y ∈ [6 352 000, 6 353 000]) ;
  - `url_npl` : URL du nuage classé (`…/LHD_FXX_0376_6353_PTS_LAMB93_IGN69.copc.laz`) ;
  - `url_mnt`, `url_mns`, `url_mnh` : requêtes WMS-R GetMap toutes faites sur la dalle (2000 × 2000 px) ;
  - `date_debut_acquisition`, `nombre_points`, `procede_classement` (`IGN_AUTO_V5`), `systeme_altimetrique` (`IGN69`).
- Le filtre BBOX du WFS renvoie aussi les dalles qui touchent seulement le bord : le client refiltre par intersection réelle.
- Pas de dalle renvoyée = **pas de couverture LiDAR HD** sur la zone (cas d'erreur à gérer en phase 8).

## LiDAR HD — nuages de points

- Format : **LAZ 1.4, point format 6, COPC** (Cloud Optimized Point Cloud), Lambert-93 (CRS WKT intégré, EPSG:2154), altitudes IGN69.
- Taille constatée : dalle `0376_6353` (Landes) = 115 Mo, 24,8 millions de points (~25 pts/m²).
- Classes ASPRS observées : 1 non classé, 2 sol, 3 végétation basse, 4 moyenne, 5 haute, 6 bâtiment.
- Le serveur accepte les requêtes HTTP `Range` (réponse 206). **Choix : téléchargement de la dalle entière** dans le cache (`$SYLVA_CACHE_DIR/lidar/`), une dalle servant à toutes les parcelles voisines ; fichier temporaire propre à chaque processus, renommage atomique, vérification de `Content-Length`, progression octet par octet remontée dans l'interface.
- **Lecture locale par l'index COPC** : seuls les nœuds de l'octree qui touchent l'emprise sont décompressés (`laspy.CopcReader.query`), par blocs de 500 m pour borner la mémoire. Mesuré sur la dalle d'Escource pour une parcelle de 2,4 ha : 0,22 s au lieu de 1,0 s pour une lecture complète, mêmes points (vérifié par un test qui compare les deux rasters cellule par cellule). Fichiers non COPC : lecture complète par blocs.

## LiDAR HD — MNT / MNS / MNH dérivés

- WMS-R : `https://data.geopf.fr/wms-r`, `FORMAT=image/geotiff`, `CRS=EPSG:2154`
- Couches : `IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`, `…_MNS_…`, `…_MNH_…`
- Résolution 0,5 m, `float32`, nodata `-9999`.
- **Grille** : centres de pixels sur les multiples de 0,5 m, donc bords à `x.25` / `x.75` (cf. `BBOX=375999.75,…` dans les métadonnées). Le client aligne les emprises (`snap_bounds`) pour éviter tout rééchantillonnage.
- **Limite** : `WIDTH`/`HEIGHT` ≤ 5 010 px (erreur `InvalidParameterValue` au-delà, renvoyée en XML avec un code 200). Le client découpe en blocs de 1 000 m (2 000 px) et vérifie le `Content-Type`.
- **Problème constaté** : le GeoTIFF renvoyé a un CRS incomplet (datum « unknown », ellipsoïde « unretrievable - using WGS84 »). Les paramètres de projection sont ceux du Lambert-93 ; on **force EPSG:2154** à l'écriture.
- Vérifié sur l'échantillon : `MNH == max(MNS − MNT, 0)` au pixel près. Ces rasters donnent le chemin « raster prêt à l'emploi » ; le chemin de référence reste le calcul depuis le nuage (phase 2).

## BD Forêt V2

- WFS : `https://data.geopf.fr/wfs/ows`, couche `LANDCOVER.FORESTINVENTORY.V2:formation_vegetale`
- Requête par BBOX Lambert-93, pagination `COUNT`/`STARTINDEX` (pages de 1 000).
- Attributs : `code_tfv` (ex. `FF2-51-51`), `tfv` (« Forêt fermée de pin maritime pur »), `tfv_g11`, `essence` (« Pin maritime », `NR` si non renseigné).
- Les polygones sont grands (souvent plusieurs km²) : le client intersecte avec la parcelle et agrège les surfaces par type ; l'essence dominante est celle qui couvre le plus de surface parmi les formations forestières (codes `F*`). `forest_share` servira à détecter une parcelle non forestière (phase 8).
- Autres couches forêt disponibles non utilisées : `IGNF_MASQUE-FORET.2021-2023:masque_foret`, `BDTOPO_V3:foret_publique`, `ONF.FORETS_PUBLIQUES:ONF_FORETS_PUBLIQUES`.

## Géocodage

- `https://data.geopf.fr/geocodage/search?q=…&index=address|parcel|poi&limit=…`
- `index=address` : adresses et communes (`label`, `citycode`, coordonnées WGS84).
- `index=parcel` : recherche par identifiant de parcelle (`q=400940000B0141`), renvoie le point de la parcelle.

## Fonds de carte WMTS

- Capacités : `https://data.geopf.fr/wmts?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetCapabilities`
- Modèle de tuile (MapLibre, `TILEMATRIXSET=PM`, Web Mercator) :
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER={couche}&STYLE={style}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT={format}`

| Couche | Style | Format |
|---|---|---|
| `ORTHOIMAGERY.ORTHOPHOTOS` | `normal` | `image/jpeg` |
| `GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2` | `normal` | `image/png` |
| `CADASTRALPARCELS.PARCELLAIRE_EXPRESS` | `PCI vecteur` (surimpression) ou `normal` | `image/png` |

Les capacités annoncent `PM_0_19` ; `PM` fonctionne aussi. CORS : `Access-Control-Allow-Origin: *`, le front peut appeler directement.

Le cadastre WMTS est **orange vif (#FF8000) dans les deux styles** (`normal` et `PCI vecteur`). Sur la photo aérienne il se confond avec une sélection colorée : le front le désature et l'éclaircit côté MapLibre (`raster-saturation: -1`, `raster-brightness-min: 0.55`), ce qui donne un trait gris clair.

## Jeu d'exemple hors ligne

Voir `data/samples/README.md`. Généré par `python -m worker.tools.make_sample --insee 40094 --section B --numero 141`. Avec `SYLVA_OFFLINE=1`, tous les clients lisent `data/samples/` et aucun appel réseau n'est fait.
