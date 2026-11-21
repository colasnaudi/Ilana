import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRecent } from "../recent";
import { treeBuffer, useSession } from "../session";
import { useStore } from "../store";
import {
  COVER,
  FakeSocket,
  SAMPLE_GEOMETRY,
  SAMPLE_PARCEL,
  ESTIMATION,
  SPECIES,
  mockApi,
  treesBatch,
  renderWithQuery,
} from "../test/utils";
import { EstimationSession } from "./EstimationSession";
import { ParcelPanel } from "./ParcelPanel";
import { SearchBox } from "./SearchBox";

beforeEach(() => {
  useStore.setState({ selection: null, selectionSeq: 0 });
  useRecent.setState({ items: [] });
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
      "/api/estimations": ESTIMATION,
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
    const steps = screen.getByRole("list", { name: "Avancement du calcul" });
    expect(within(steps).getByText("Repérage des arbres").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    act(() => FakeSocket.last!.emit({ type: "trees", batch: treesBatch(3) }));
    expect(screen.getByText("Arbres repérés jusqu'ici").nextElementSibling).toHaveTextContent("3");
    // Les arbres vont dans le tampon de la scène 3D, qui devient la vue active.
    expect(treeBuffer.count).toBe(3);
    expect(useSession.getState().view).toBe("3d");
    act(() => FakeSocket.last!.emit({ type: "done", summary: ESTIMATION }));
    // Panneau de résultats calculé côté client (modèle TS, vraie config des essences).
    expect(await screen.findByText("Valeur indicative du bois sur pied")).toBeInTheDocument();
    // 3 arbres seulement : pénalité « peu d'arbres » (score 3 − 1 = 2) → confiance moyenne.
    // L'icône est décorative : le nom accessible est le texte seul.
    expect(screen.getByRole("heading", { name: "Confiance moyenne" })).toBeInTheDocument();
    expect(
      screen.getByText("Peu d'arbres détectés : indicateurs peu stables."),
    ).toBeInTheDocument();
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
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useStore.getState().selection?.kind).toBe("parcel"));
    expect(calls[0]!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=141");
    expect(useStore.getState().focus).not.toBeNull();
  });

  it("propose la parcelle d'une commune écrite en toutes lettres", async () => {
    const calls = mockApi({
      "/api/geocode": [
        { label: "Escource", lon: -1.03, lat: 44.16, kind: "municipality", citycode: "40094" },
      ],
      "/api/parcels/search": SAMPLE_PARCEL,
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "Escource b 141" } });
    const option = (await screen.findByText(/Escource \(40094\)/)).closest('[role="option"]')!;
    expect(option).toHaveTextContent("Section B, n° 141");
    fireEvent.click(option);
    await waitFor(() => expect(useStore.getState().selection).not.toBeNull());
    expect(calls.at(-1)!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=141");
  });

  it("Entrée cherche le texte tapé, sans reprendre une ancienne suggestion", async () => {
    const calls = mockApi({
      "/api/geocode": [
        { label: "Escource", lon: -1.03, lat: 44.16, kind: "municipality", citycode: "40094" },
      ],
      "/api/parcels/search": SAMPLE_PARCEL,
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    // Une première recherche laisse des suggestions…
    fireEvent.change(input, { target: { value: "40094 B 141" } });
    await new Promise((r) => setTimeout(r, 300));
    // …puis on tape autre chose et on valide aussitôt, avant la fin du délai de saisie.
    fireEvent.change(input, { target: { value: "Escource B 249" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(calls.at(-1)!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=249"),
    );
    expect(calls.some((c) => c.url.endsWith("numero=141"))).toBe(false);
  });

  it("une commune cherchée depuis la vue 3D ramène sur la carte", async () => {
    mockApi({
      "/api/geocode": [
        { label: "Calzan", lon: 1.73, lat: 42.95, kind: "municipality", citycode: "09072" },
      ],
    });
    act(() => {
      useSession.getState().start(ESTIMATION as never);
      useSession.getState().setView("3d");
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "Calzan" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useSession.getState().view).toBe("map"));
    expect(useStore.getState().focus).not.toBeNull();
  });

  it("une nouvelle recherche de lieu referme le volet de la parcelle précédente", async () => {
    mockApi({
      "/api/geocode": [
        { label: "Calzan", lon: 1.73, lat: 42.95, kind: "municipality", citycode: "09072" },
      ],
    });
    act(() => {
      useStore
        .getState()
        .select({ kind: "parcel", parcel: SAMPLE_PARCEL as never, geometry: SAMPLE_GEOMETRY });
      useStore.getState().setPanel("portfolio");
      useSession.getState().start(ESTIMATION as never);
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "Calzan" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useStore.getState().selection).toBeNull());
    expect(useSession.getState().estimation).toBeNull();
    expect(useStore.getState().panel).toBe("parcel");
  });

  it("garde les recherches récentes, les rejoue et les supprime", async () => {
    const calls = mockApi({
      "/api/geocode": [
        { label: "Calzan", lon: 1.73, lat: 42.95, kind: "municipality", citycode: "09072" },
      ],
      "/api/parcels/search": SAMPLE_PARCEL,
    });
    renderWithQuery(<SearchBox />);
    const input = screen.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
    fireEvent.change(input, { target: { value: "40094 B 141" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useRecent.getState().items).toHaveLength(1));
    fireEvent.change(input, { target: { value: "Calzan" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useRecent.getState().items).toHaveLength(2));
    // La plus récente en tête ; une recherche refaite remonte sans doublon.
    expect(useRecent.getState().items.map((r) => r.label)).toEqual([
      "Calzan",
      "Parcelle B 141, Escource (40094)",
    ]);

    // Champ vide : la liste des recherches récentes s'ouvre.
    fireEvent.change(input, { target: { value: "" } });
    const recent = await screen.findByRole("region", { name: "Recherches récentes" });
    const n = calls.length;
    fireEvent.click(
      within(recent).getByRole("button", { name: "Parcelle B 141, Escource (40094)" }),
    );
    await waitFor(() => expect(calls.length).toBe(n + 1));
    expect(calls.at(-1)!.url).toBe("/api/parcels/search?insee=40094&section=B&numero=141");

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(
      await screen.findByRole("button", { name: "Retirer « Calzan » des recherches récentes" }),
    );
    expect(useRecent.getState().items.map((r) => r.label)).toEqual([
      "Parcelle B 141, Escource (40094)",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Tout effacer" }));
    expect(useRecent.getState().items).toEqual([]);
    expect(screen.queryByRole("region", { name: "Recherches récentes" })).toBeNull();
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
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Aucune parcelle ne correspond");
  });
});
