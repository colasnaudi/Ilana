import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import parcelRaw from "../../../../data/samples/400940000B0141/parcel.geojson?raw";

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

export const SPECIES = {
  version: 1,
  calibration_status: "a_calibrer",
  price_unit: "€/m³",
  price_reference: "",
  default_species: "pin_maritime",
  confidence: {},
  species: {
    pin_maritime: { label: "Pin maritime", group: "resineux" },
    chene: { label: "Chêne", group: "feuillus" },
  },
};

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
