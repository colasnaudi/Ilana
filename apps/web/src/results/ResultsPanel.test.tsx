import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useSession } from "../session";
import { ESTIMATION, SPECIES, mockApi, renderWithQuery, treesBatch } from "../test/utils";
import { ResultsPanel } from "./ResultsPanel";

/** Lit un montant affiché « 12 300 » → 12300 (espaces fines comprises). */
const amount = (text: string) => Number(text.replace(/[^\d]/g, ""));

beforeEach(() => {
  mockApi({ "/api/config/species": SPECIES });
  act(() => {
    useSession.getState().start(ESTIMATION as never);
    useSession.getState().addTrees(treesBatch(600));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function valueRange() {
  const p = (await screen.findByText("Valeur indicative du bois sur pied")).nextElementSibling!;
  const [low, high] = p.textContent!.split(" à ");
  return [amount(low!), amount(high!)];
}

describe("ResultsPanel", () => {
  it("affiche valeur, confiance, indicateurs, histogramme et catégories", async () => {
    renderWithQuery(<ResultsPanel />);
    const [low, high] = await valueRange();
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low!);
    expect(screen.getByRole("heading", { name: /^Confiance/ })).toBeInTheDocument();
    expect(screen.getByText(/encore à calibrer/)).toBeInTheDocument();
    expect(screen.getByText("Hauteur dominante H0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Valeur et prix" }));
    expect(screen.getByText("Volume par catégorie de diamètre")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Peuplement" }));
    expect(screen.getByRole("img", { name: "Histogramme des hauteurs" })).toBeInTheDocument();
    // Tableau accessible de l'histogramme : 600 arbres au total
    const table = screen.getAllByRole("table")[0]!;
    const total = within(table)
      .getAllByRole("row")
      .slice(1)
      .reduce((s, r) => s + amount(r.lastElementChild!.textContent!), 0);
    expect(total).toBe(600);
  });

  it("recalcule instantanément quand le prix change", async () => {
    renderWithQuery(<ResultsPanel />);
    const [low] = await valueRange();
    fireEvent.click(screen.getByRole("tab", { name: "Valeur et prix" }));
    fireEvent.change(screen.getByRole("slider", { name: /Prix du bois/ }), {
      target: { value: "2" },
    });
    expect(screen.getByText("200 % des barèmes")).toBeInTheDocument();
    const [low2] = await valueRange();
    // Arrondi d'affichage à la centaine : le double à 100 € près.
    expect(Math.abs(low2! - 2 * low!)).toBeLessThanOrEqual(100);
  });

  it("affiche la récolte selon le taux de prélèvement", async () => {
    renderWithQuery(<ResultsPanel />);
    await valueRange();
    expect(screen.queryByText(/^Récolte de/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Valeur et prix" }));
    fireEvent.change(screen.getByRole("slider", { name: /Part du volume récoltée/ }), {
      target: { value: "0.3" },
    });
    // Rappelée sous la valeur (en tête) et détaillée sous le curseur.
    expect(screen.getAllByText(/^Récolte de 30 %/)).toHaveLength(2);
  });

  it("signale qu'un changement de groupe d'essence demande un nouveau repérage", async () => {
    renderWithQuery(<ResultsPanel />);
    await valueRange();
    fireEvent.click(screen.getByRole("tab", { name: "Peuplement" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Essence principale" }), {
      target: { value: "chene" },
    });
    expect(screen.getByText(/repérés avec les réglages des résineux/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Relancer le repérage" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Essence principale" }), {
      target: { value: "douglas" },
    });
    expect(screen.queryByRole("button", { name: "Relancer le repérage" })).toBeNull();
  });

  it("exporte les arbres en CSV avec l'avertissement, et lance l'impression", async () => {
    const blobs: Blob[] = [];
    const orig = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = (b: Blob) => (blobs.push(b), "blob:x");
    URL.revokeObjectURL = () => {};
    onTestFinished(() => {
      URL.createObjectURL = orig.create;
      URL.revokeObjectURL = orig.revoke;
    });
    // happy-dom ne fournit pas window.print.
    const print = vi.fn();
    vi.stubGlobal("print", print);
    renderWithQuery(<ResultsPanel />);
    await valueRange();
    fireEvent.click(screen.getByRole("button", { name: "Arbres (CSV)" }));
    const csv = await blobs[0]!.text();
    expect(csv).toContain("Estimation indicative");
    expect(csv.trim().split("\r\n")).toHaveLength(602);
    fireEvent.click(screen.getByRole("button", { name: "Imprimer le résumé" }));
    expect(print).toHaveBeenCalled();
  });
});
