import type { AreaGeometry } from "../lib/geo";
import type { components } from "./schema";

/** Client HTTP minimal. Toutes les routes de l'API passent par le préfixe /api (proxy Vite). */
export const API_BASE = "/api";

/** Erreur de l'API : code stable + message en français destiné à l'utilisateur. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(0, "network", "Le serveur Sylva ne répond pas. Vérifiez votre connexion.");
  }
  if (!res.ok) {
    let code = "http_error";
    let message = `Erreur ${res.status}.`;
    try {
      const body = (await res.json()) as { detail?: { code?: string; message?: string } };
      code = body.detail?.code ?? code;
      message = body.detail?.message ?? message;
    } catch {
      /* corps non JSON */
    }
    throw new ApiError(res.status, code, message);
  }
  return (await res.json()) as T;
}

const postJson = <T>(path: string, body: unknown) =>
  getJson<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const fetchHealth = () => getJson<HealthResponse>("/health");

// --- Types générés depuis l'OpenAPI de l'API (pnpm gen:api) ---

type Schemas = components["schemas"];
export type HealthResponse = Schemas["HealthResponse"];
export type ParcelOut = Schemas["ParcelOut"];
export type ForestCoverOut = Schemas["ForestCoverOut"];
export type GeocodeOut = Schemas["GeocodeOut"];
export type EstimationCreate = Schemas["EstimationCreate"];
export type EstimationOut = Schemas["EstimationOut"];
export type Indicators = Schemas["Indicators"];
export type RunSummary = Schemas["RunSummary"];
export type TreesColumns = Schemas["TreesColumns"];
export type TerrainOut = Schemas["TerrainOut"];

/** Lot d'arbres diffusé par le WebSocket (mêmes colonnes que TreesColumns, sans count). */
export type TreesBatch = Omit<TreesColumns, "count">;

/** Événements du WebSocket /ws/estimations/{id} (le WebSocket n'est pas décrit par OpenAPI). */
export type EstimationEvent =
  | { type: "progress"; stage: string | null; pct: number }
  | { type: "terrain" }
  | { type: "trees"; batch: TreesBatch }
  | { type: "done"; summary: EstimationOut }
  | { type: "error"; code?: string | null; message: string };

export type SpeciesConfig = Schemas["SpeciesConfig"];
export type Species = Schemas["Species"];

export const searchParcel = (insee: string, section: string, numero: string) =>
  getJson<ParcelOut>(`/parcels/search?${new URLSearchParams({ insee, section, numero })}`);

export const parcelAt = (lon: number, lat: number) =>
  getJson<ParcelOut>(`/parcels/at?lon=${lon}&lat=${lat}`);

export const forestCover = (geometry: unknown) =>
  postJson<ForestCoverOut>("/parcels/forest-cover", { geometry });

export const geocode = (q: string) =>
  getJson<GeocodeOut[]>(`/geocode?${new URLSearchParams({ q, index: "address", limit: "6" })}`);

export const fetchSpeciesConfig = () => getJson<SpeciesConfig>("/config/species");
export const fetchLimits = () => getJson<{ max_area_ha: number }>("/config/limits");

/** Les géométries GeoJSON sont typées « objet libre » dans l'OpenAPI : on les précise ici. */
export type EstimationRequest = Omit<EstimationCreate, "geometry"> & {
  geometry?: AreaGeometry | null;
};

export const createEstimation = (body: EstimationRequest) =>
  postJson<EstimationOut>("/estimations", body);

export const fetchEstimation = (id: string) => getJson<EstimationOut>(`/estimations/${id}`);
export const fetchTerrain = (id: string) => getJson<TerrainOut>(`/estimations/${id}/terrain`);

export function estimationSocketUrl(id: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws/estimations/${id}`;
}
