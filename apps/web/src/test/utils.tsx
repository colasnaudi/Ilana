import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { parse as parseYaml } from "yaml";
import parcelRaw from "../../../../data/samples/400940000B0141/parcel.geojson?raw";
import speciesYaml from "../../../../shared/config/species.yaml?raw";

export const SAMPLE_GEOMETRY = JSON.parse(parcelRaw).geometry;

export const SAMPLE_PARCEL = {
  idu: "400940000B0141",
  code_insee: "40094",
  section: "0B",
  numero: "0141",
  commune: "Escource",
  contenance_m2: 24200,
  area_ha: 2.43,
  geometry: SAMPLE_GEOMETRY,
};

/** Configuration réelle des essences (celle que sert l'API). */
export const SPECIES = parseYaml(speciesYaml);

export const COVER = {
  cover: {
    shares: [
      {
        code_tfv: "FF2-51-51",
        tfv: "Forêt fermée de pin maritime pur",
        essence: "Pin maritime",
        area_m2: 24300,
        share: 1,
      },
    ],
    forest_share: 1,
    dominant_essence: "Pin maritime",
  },
  suggested_species: "pin_maritime",
  suggested_species_label: "Pin maritime",
  is_forest: true,
};

type Route = (url: string, init?: RequestInit) => unknown;

/** Remplace fetch par un routeur simple : { "/api/chemin": réponse | fonction }. */
export function mockApi(routes: Record<string, unknown | Route>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key)
      return new Response(JSON.stringify({ detail: { code: "x", message: "?" } }), { status: 404 });
    const r = routes[key];
    const body = typeof r === "function" ? (r as Route)(url, init) : r;
    if (body instanceof Response) return body;
    return Response.json(body);
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

export function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/** WebSocket simulé : le test pousse les messages du serveur. */
export class FakeSocket {
  static last: FakeSocket | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.last = this;
  }
  emit(ev: unknown) {
    this.onmessage?.({ data: JSON.stringify(ev) });
  }
  close() {}
}

/** Lot d'arbres réalistes (pin maritime adulte). */
export function treesBatch(n: number, start = 0) {
  const ids = Array.from({ length: n }, (_, i) => start + i);
  return {
    id: ids,
    x: ids.map((i) => 376200 + (i % 20) * 4),
    y: ids.map((i) => 6352400 + Math.floor(i / 20) * 4),
    z_ground: ids.map(() => 49),
    height: ids.map((i) => 14 + (i % 7)),
    crown_area_m2: ids.map(() => 14),
    crown_diameter_m: ids.map((i) => 3.5 + (i % 3) * 0.5),
    regen: ids.map(() => false),
  };
}

export const ESTIMATION = {
  id: "est-1",
  run_id: "run-1",
  status: "queued",
  area_ha: 2.43,
  parcel_idu: "400940000B0141",
  params: { species: "pin_maritime", age_years: null, harvest_rate: 0, price_factor: 1 },
  geometry: SAMPLE_GEOMETRY,
  geometry_l93: {
    type: "Polygon",
    coordinates: [
      [
        [376200, 6352400],
        [376300, 6352400],
        [376300, 6352500],
        [376200, 6352400],
      ],
    ],
  },
};
