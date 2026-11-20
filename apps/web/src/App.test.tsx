import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
  it("affiche l'avertissement d'estimation indicative", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderApp();
    expect(screen.getByRole("note")).toHaveTextContent("Estimation indicative");
  });

  it("affiche l'état des services renvoyé par l'API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          status: "degraded",
          version: "0.1.0",
          pipeline_version: "0.1.0",
          services: { database: { status: "ok" }, worker: { status: "error" } },
        }),
      ),
    );
    renderApp();
    expect(await screen.findByText("Base de données")).toBeInTheDocument();
    expect(screen.getByText("opérationnel")).toBeInTheDocument();
    expect(screen.getByText("indisponible")).toBeInTheDocument();
  });

  it("signale une API injoignable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 502 })),
    );
    renderApp();
    expect(await screen.findByRole("alert")).toHaveTextContent("L'API ne répond pas");
  });
});
