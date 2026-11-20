# Jeux de données d'exemple (mode hors ligne)

## 400940000B0141 — Escource (Landes)

Parcelle cadastrale 40094 / section 0B / n° 0141, 2,43 ha, futaie régulière de pin maritime (BD Forêt V2 : « Forêt fermée de pin maritime pur » sur 100 % de la parcelle). Hauteur de canopée p90 ≈ 16 m.

| Fichier | Contenu |
|---|---|
| `parcel.geojson` | Géométrie de la parcelle (WGS84), attributs API Carto |
| `cloud.laz` | Nuage LiDAR HD classé découpé sur l'emprise de la parcelle + 20 m (2,17 M points, Lambert-93) |
| `mnt.tif`, `mns.tif`, `mnh.tif` | Rasters IGN LiDAR HD à 0,5 m sur la même emprise |
| `bdforet.geojson` | Polygones BD Forêt V2 qui touchent l'emprise (Lambert-93) |
| `sample.json` | Emprise, dalle source, date d'acquisition (22/08/2023), date de création |

Source : dalle `LHD_FXX_0376_6353` (IGN, mission 23LHD2EO). Licence Ouverte Etalab 2.0.

Régénération (réseau requis) :

```bash
uv run python -m worker.tools.make_sample --insee 40094 --section B --numero 141
```
