/** Client HTTP minimal. Toutes les routes de l'API passent par le préfixe /api (proxy Vite). */
export const API_BASE = "/api";

export type ServiceStatus = { status: "ok" | "error"; detail?: string | null };
export type HealthResponse = {
  status: "ok" | "degraded";
  version: string;
  pipeline_version: string;
  services: Record<string, ServiceStatus>;
};

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) throw new Error(`Erreur ${res.status} sur ${path}`);
  return (await res.json()) as T;
}

export const fetchHealth = () => getJson<HealthResponse>("/health");
