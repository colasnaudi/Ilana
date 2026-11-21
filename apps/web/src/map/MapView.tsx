import {
  Map as MlMap,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// Le pré-empaquetage de Vite déplace MapLibre : l'URL du web worker doit être donnée explicitement.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import { ApiError, parcelAt } from "../api/client";
import {
  bbox,
  closeRing,
  selfIntersects,
  type AreaGeometry,
  type PolygonGeometry,
  type Position,
} from "../lib/geo";
import { usePortfolio } from "../portfolio";
import { useStore } from "../store";
import { ATTRIBUTION, IGN, INITIAL_VIEW, MIN_SELECT_ZOOM } from "./ign";

setWorkerUrl(workerUrl);

// Tokens Ilana : résine (seul signal chaud, visible sur l'orthophoto) et night.
const RESIN = "#e89a55";
const SHADE = "#0e1d15";
const SAVED = "#c9f27b";
const EMPTY = { type: "FeatureCollection" as const, features: [] };

/** Polygone « monde » percé des contours extérieurs de la sélection. */
function outsideMask(g: AreaGeometry): PolygonGeometry {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const world: Position[] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  return { type: "Polygon", coordinates: [world, ...polys.map((p) => p[0]!)] };
}

/**
 * Exécute `fn` dès que les sources du style existent. Ne pas utiliser `isStyleLoaded()` :
 * il vaut `false` tant que des tuiles se chargent, et l'événement `load` ne se produit
 * qu'une fois ; une mise à jour arrivée pendant un chargement de tuiles serait perdue.
 */
function whenReady(map: MlMap, fn: () => void) {
  if (map.getSource("selection")) fn();
  else map.once("load", fn);
}

/** Distance en pixels entre deux positions, pour « cliquer sur le premier sommet ». */
function pxDistance(map: MlMap, a: Position, b: Position): number {
  const pa = map.project(a);
  const pb = map.project(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

export function MapView() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const basemap = useStore((s) => s.basemap);
  const selection = useStore((s) => s.selection);
  const saved = usePortfolio((s) => s.items);
  const draft = useStore((s) => s.draft);
  const drawing = useStore((s) => s.drawing);
  const focus = useStore((s) => s.focus);

  // Création de la carte (une seule fois).
  useEffect(() => {
    if (!container.current) return;
    const map = new MlMap({
      container: container.current,
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      maxZoom: 19,
      doubleClickZoom: false,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          ortho: {
            type: "raster",
            tiles: [IGN.ortho],
            tileSize: 256,
            maxzoom: 19,
            attribution: ATTRIBUTION,
          },
          plan: {
            type: "raster",
            tiles: [IGN.plan],
            tileSize: 256,
            maxzoom: 19,
            attribution: ATTRIBUTION,
          },
          cadastre: {
            type: "raster",
            tiles: [IGN.cadastre],
            tileSize: 256,
            minzoom: 13,
            maxzoom: 19,
          },
          portfolio: { type: "geojson", data: EMPTY },
          selection: { type: "geojson", data: EMPTY },
          mask: { type: "geojson", data: EMPTY },
          draft: { type: "geojson", data: EMPTY },
        },
        layers: [
          { id: "ortho", type: "raster", source: "ortho" },
          { id: "plan", type: "raster", source: "plan", layout: { visibility: "none" } },
          {
            // Les tuiles IGN sont orange vif dans les deux styles : désaturées et éclaircies,
            // elles deviennent un trait gris clair et laissent la résine seule couleur chaude.
            id: "cadastre",
            type: "raster",
            source: "cadastre",
            minzoom: 14,
            paint: {
              "raster-saturation": -1,
              "raster-brightness-min": 0.55,
              "raster-opacity": 0.9,
            },
          },
          {
            // Tout ce qui est hors de la zone choisie est assombri : la parcelle ressort sur
            // n'importe quel fond.
            id: "selection-mask",
            type: "fill",
            source: "mask",
            paint: { "fill-color": SHADE, "fill-opacity": 0.5 },
          },
          {
            // Parcelles de « Mes parcelles » : contour clair en tirets (canopy-1), au-dessus
            // du masque pour rester visibles autour de la parcelle en cours.
            id: "portfolio-casing",
            type: "line",
            source: "portfolio",
            paint: { "line-color": SHADE, "line-width": 4, "line-opacity": 0.5 },
          },
          {
            id: "portfolio-line",
            type: "line",
            source: "portfolio",
            paint: { "line-color": SAVED, "line-width": 2, "line-dasharray": [3, 2] },
          },
          {
            id: "selection-fill",
            type: "fill",
            source: "selection",
            paint: { "fill-color": RESIN, "fill-opacity": 0.08 },
          },
          {
            id: "selection-casing",
            type: "line",
            source: "selection",
            paint: { "line-color": SHADE, "line-width": 6, "line-opacity": 0.55 },
          },
          {
            id: "selection-line",
            type: "line",
            source: "selection",
            paint: { "line-color": RESIN, "line-width": 3.5 },
          },
          {
            id: "draft-line",
            type: "line",
            source: "draft",
            filter: ["==", ["geometry-type"], "LineString"],
            paint: { "line-color": RESIN, "line-width": 2.5, "line-dasharray": [2, 1.5] },
          },
          {
            id: "draft-points",
            type: "circle",
            source: "draft",
            filter: ["==", ["geometry-type"], "Point"],
            paint: {
              "circle-radius": ["case", ["get", "first"], 7, 4.5],
              "circle-color": RESIN,
              "circle-stroke-color": SHADE,
              "circle-stroke-width": 2,
            },
          },
        ],
      },
    });
    map.addControl(new NavigationControl({ visualizePitch: false }), "bottom-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    mapRef.current = map;

    const finish = () => {
      const { draft: pts, finishDrawing, notify } = useStore.getState();
      const g = closeRing(pts);
      if (!g) {
        notify({ tone: "info", text: "Place au moins trois points pour fermer la zone." });
        return;
      }
      if (selfIntersects(pts)) {
        notify({
          tone: "error",
          text: "Le contour se croise. Retire le dernier point (Retour arrière) et reprends.",
        });
        return;
      }
      notify(null);
      finishDrawing(g);
    };

    map.on("click", async (e: MapMouseEvent) => {
      const st = useStore.getState();
      const p: Position = [e.lngLat.lng, e.lngLat.lat];
      if (st.drawing) {
        const first = st.draft[0];
        if (first && st.draft.length >= 3 && pxDistance(map, first, p) < 12) finish();
        else st.addPoint(p);
        return;
      }
      if (map.getZoom() < MIN_SELECT_ZOOM) {
        st.notify({
          tone: "info",
          text: "Rapproche-toi pour choisir une parcelle : le cadastre s'affiche en zoomant.",
        });
        return;
      }
      map.getCanvas().style.cursor = "progress";
      try {
        const parcel = await parcelAt(p[0], p[1]);
        st.notify(null);
        st.select({ kind: "parcel", parcel, geometry: parcel.geometry as never });
      } catch (err) {
        st.notify({
          tone: "error",
          text: err instanceof ApiError ? err.message : "La parcelle n'a pas pu être chargée.",
        });
      } finally {
        map.getCanvas().style.cursor = "";
      }
    });
    map.on("dblclick", (e: MapMouseEvent) => {
      if (useStore.getState().drawing) {
        e.preventDefault();
        finish();
      }
    });

    const onKey = (ev: KeyboardEvent) => {
      const st = useStore.getState();
      if (!st.drawing) return;
      const target = ev.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (ev.key === "Escape") st.cancelDrawing();
      else if (ev.key === "Backspace") {
        ev.preventDefault();
        st.undoPoint();
      } else if (ev.key === "Enter") finish();
    };
    window.addEventListener("keydown", onKey);
    // Le conteneur change de taille sans que la fenêtre change (écran Mes parcelles, feuille
    // du téléphone) : MapLibre ne le voit pas seul.
    const resize = new ResizeObserver(() => map.resize());
    if (container.current) resize.observe(container.current);
    return () => {
      resize.disconnect();
      window.removeEventListener("keydown", onKey);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Fond de carte
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      map.setLayoutProperty("ortho", "visibility", basemap === "ortho" ? "visible" : "none");
      map.setLayoutProperty("plan", "visibility", basemap === "plan" ? "visible" : "none");
    };
    whenReady(map, apply);
  }, [basemap]);

  // Parcelle sélectionnée
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      (map.getSource("selection") as GeoJSONSource | undefined)?.setData(
        selection ? { type: "Feature", geometry: selection.geometry, properties: {} } : EMPTY,
      );
      (map.getSource("mask") as GeoJSONSource | undefined)?.setData(
        selection
          ? { type: "Feature", geometry: outsideMask(selection.geometry), properties: {} }
          : EMPTY,
      );
    };
    whenReady(map, apply);
  }, [selection]);

  // Contours de « Mes parcelles »
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () =>
      (map.getSource("portfolio") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: saved.map((p) => ({
          type: "Feature" as const,
          geometry: p.selection.geometry,
          properties: { key: p.key },
        })),
      });
    whenReady(map, apply);
  }, [saved]);

  // Tracé en cours
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = drawing ? "crosshair" : "";
    const features = [
      ...(draft.length >= 2
        ? [
            {
              type: "Feature" as const,
              geometry: { type: "LineString" as const, coordinates: draft },
              properties: {},
            },
          ]
        : []),
      ...draft.map((c, i) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: c },
        properties: { first: i === 0 },
      })),
    ];
    const apply = () =>
      (map.getSource("draft") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features,
      });
    whenReady(map, apply);
  }, [draft, drawing]);

  /** Marges de cadrage : sur téléphone, la feuille du panneau couvre le bas de la carte. */
  const padding = () => {
    const h = container.current?.clientHeight ?? 0;
    return window.innerWidth < 1024
      ? { top: 80, left: 40, right: 40, bottom: Math.round(h * 0.6) }
      : 80;
  };

  // Recentrage demandé (recherche)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.fitBounds(focus.bbox, { padding: padding(), maxZoom: 17, duration: 900 });
  }, [focus]);

  // Recentrage sur une nouvelle sélection hors écran
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selection) return;
    const [x0, y0, x1, y1] = bbox(selection.geometry);
    const b = map.getBounds();
    if (!b.contains([x0, y0]) || !b.contains([x1, y1])) {
      map.fitBounds([x0, y0, x1, y1], { padding: padding(), maxZoom: 17, duration: 700 });
    }
  }, [selection]);

  // Conteneur positionné séparé : la feuille de style MapLibre impose `position: relative`
  // à l'élément de la carte, ce qui annulerait un `absolute inset-0` posé dessus.
  return (
    <div className="absolute inset-0">
      <div
        ref={container}
        className="h-full w-full"
        role="application"
        aria-label="Carte : clique sur une parcelle pour la sélectionner"
      />
    </div>
  );
}
