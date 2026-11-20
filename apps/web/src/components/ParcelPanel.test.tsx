import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { treeBuffer, useSession } from "../session";
import { useStore } from "../store";
import {
  COVER,
  FakeSocket,
  SAMPLE_GEOMETRY,
  SAMPLE_PARCEL,
  SPECIES,
  mockApi,
  renderWithQuery,
} from "../test/utils";
import { EstimationSession } from "./EstimationSession";
import { ParcelPanel } from "./ParcelPanel";
import { SearchBox } from "./SearchBox";

beforeEach(() => {
  useStore.setState({ selection: null, selectionSeq: 0 });
  useSession.getState().clear();
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => vi.unstubAllGlobals());

const BASE_ROUTES = {
  "/api/config/species": SPECIES,
  "/api/config/limits": { max_area_ha: 200 },
  "/api/parcels/forest-cover": COVER,
};

describe("ParcelPanel", () => {
  it("affiche la parcelle, la BD Forêt et lance l'estimation suivie en direct", async () => {
    const calls = mockApi({
      ...BASE_ROUTES,
      "/api/estimations": {
        id: "est-1",
        run_id: "run-1",
        status: "queued",
        area_ha: 2.43,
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
      },
    });
    useStore
      .getState()
      .select({ kind: "parcel", parcel: SAMPLE_PARCEL as never, geometry: SAMPLE_GEOMETRY });
    renderWithQuery(
      <>
        <EstimationSession />
        <ParcelPanel />
      </>,
    );

    expect(screen.getByRole("heading", { name: "Parcelle B 141" })).toBeInTheDocument();
    expect(screen.getByText("Escource (40094)")).toBeInTheDocument();
    expect(await screen.findByText("Forêt fermée de pin maritime pur")).toBeInTheDocument();
    const select = screen.getByRole("combobox", {
      name: "Essence principale",
    }) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("pin_maritime"));
    expect(screen.getByRole("option", { name: "Pin maritime (BD Forêt)" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Estimer cette parcelle" }));

    await waitFor(() => expect(FakeSocket.last?.url).toContain("/ws/estimations/est-1"));
    const post = calls.find((c) => c.url === "/api/estimations")!;
    const body = JSON.parse(String(post.init!.body));
    expect(body.params).toMatchObject({ species: "pin_maritime", age_years: 30 });
    expect(body.parcel_idu).toBe("400940000B0141");
    expect(body.geometry.type).toBe("MultiPolygon");

    act(() => FakeSocket.last!.emit({ type: "progress", stage: "detection", pct: 40 }));
    expect(screen.getByText("Repérage des arbres")).toBeInTheDocument();
    act(() =>
      FakeSocket.last!.emit({
        type: "trees",
        batch: {
          id: [0, 1, 2],
          x: [],
          y: [],
          z_ground: [],
          height: [],
          crown_area_m2: [],
          crown_diameter_m: [],
          regen: [],
        },
      }),
    );
    expect(screen.getByText("3 arbres")).toBeInTheDocument();
    // Les arbres vont dans le tampon de la scène 3D, qui devient la vue active.
    expect(treeBuffer.count).toBe(3);
    expect(useSession.getState().view).toBe("3d");
    act(() =>
      FakeSocket.last!.emit({
        type: "done",
        summary: {
          indicators: {
            tree_count: 1102,
            volume_m3: 474.6,
            value: { low: 11477, central: 15262, high: 19177 },
          },
        },
      }),
    );
    expect(screen.getByText("Estimation terminée")).toBeInTheDocument();
    expect(screen.getByText(/11\s477 à 19\s177 €/)).toBeInTheDocument();
  });

  it("refuse une zone trop grande", async () => {
    mockApi({ ...BASE_ROUTES, "/api/config/limits": { max_area_ha: 1 } });
    useStore.getState().finishDrawing(SAMPLE_GEOMETRY);
    renderWithQuery(<ParcelPanel />);
    expect(screen.getByRole("heading", { name: "Zone dessinée" })).toBeInTheDocument();
    expect(await screen.findByText(/dépasse 1 ha/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Estimer cette parcelle" })).toBeDisabled();
  });

  it("prévient quand la zone n'est pas boisée", async () => {
    mockApi({ ...BASE_ROUTES, "/api/parcels/forest-cover": { ...COVER, is_forest: false } });
    useStore.getState().finishDrawing(SAMPLE_GEOMETRY);
    renderWithQuery(<ParcelPanel />);
    expect(await screen.findByText(/surtout non boisée/)).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur au lancement", async () => {
    mockApi({
      ...BASE_ROUTES,
      "/api/estimations": () =>
        new Response(
          JSON.stringify({ detail: { code: "parcel_too_large", message: "Trop grand." } }),
          {
            status: 422,
          },
        ),
    });
    useStore.getState().finishDrawing(SAMPLE_GEOMETRY);
    renderWithQuery(<ParcelPanel />);
    await screen.findByText("Forêt fermée de pin maritime pur");
    fireEvent.click(screen.getByRole("button", { name: "Estimer cette parcelle" }));
    expect(await screen.findByText("Trop grand.")).toBeInTheDocument();
  });
});

describe("SearchBox", () => {
  it("trouve une parcelle par référence saisie", async () => {
    const calls = mockApi({ "/api/parcels/search": SAMPLE_PARCEL });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "40094 B 141" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(useStore.getState().selection?.kind).toBe("parcel"));
    expect(calls[0]!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=141");
    expect(useStore.getState().focus).not.toBeNull();
  });

  it("propose les communes puis cherche par section et numéro", async () => {
    const calls = mockApi({
      "/api/geocode": [
        { label: "Escource", lon: -1.03, lat: 44.16, kind: "municipality", citycode: "40094" },
      ],
      "/api/parcels/search": SAMPLE_PARCEL,
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "Escou" } });
    fireEvent.click(await screen.findByRole("button", { name: /Escource/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Section" }), { target: { value: "b" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Numéro" }), { target: { value: "141" } });
    fireEvent.click(screen.getByRole("button", { name: "Trouver" }));
    await waitFor(() => expect(useStore.getState().selection).not.toBeNull());
    expect(calls.at(-1)!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=141");
  });

  it("affiche un message clair si la parcelle n'existe pas", async () => {
    mockApi({
      "/api/parcels/search": () =>
        new Response(
          JSON.stringify({
            detail: {
              code: "parcel_not_found",
              message: "Aucune parcelle ne correspond à cette référence.",
            },
          }),
          { status: 404 },
        ),
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "40094 B 9999" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Aucune parcelle ne correspond");
  });
});
