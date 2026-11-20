import type { components } from "./schema";

/** Client HTTP minimal. Toutes les routes de l'API passent par le préfixe /api (proxy Vite). */
export const API_BASE = "/api";

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) throw new Error(`Erreur ${res.status} sur ${path}`);
  return (await res.json()) as T;
}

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
  | { type: "trees"; batch: TreesBatch }
  | { type: "done"; summary: EstimationOut }
  | { type: "error"; code?: string | null; message: string };
