import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { mockApi, renderWithQuery } from "./test/utils";

vi.mock("./map/MapView", () => ({ MapView: () => <div data-testid="carte" /> }));

afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
  it("guide l'utilisateur et affiche l'avertissement", async () => {
    mockApi({ "/api/health": { status: "ok", version: "0", pipeline_version: "0", services: {} } });
    renderWithQuery(<App />);
    expect(screen.getByRole("heading", { name: "Choisissez une parcelle" })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Estimation indicative");
    expect(screen.getByTestId("carte")).toBeInTheDocument();
    expect(await screen.findByText("Services opérationnels")).toBeInTheDocument();
  });

  it("signale un moteur de calcul indisponible", async () => {
    mockApi({
      "/api/health": {
        status: "degraded",
        version: "0",
        pipeline_version: "0",
        services: { database: { status: "ok" }, worker: { status: "error" } },
      },
    });
    renderWithQuery(<App />);
    expect(await screen.findByText("Indisponible : moteur de calcul")).toBeInTheDocument();
  });

  it("signale une API injoignable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("réseau"))),
    );
    renderWithQuery(<App />);
    expect(
      await screen.findByText("Le serveur Sylva ne répond pas. Vérifiez votre connexion."),
    ).toBeInTheDocument();
  });
});
