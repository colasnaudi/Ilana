/**
 * Parité Python / TypeScript : chaque cas de shared/estimation-cases/ (sortie calculée par
 * l'implémentation Python) est recalculé ici et comparé avec une tolérance relative de 1e-9.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { estimate } from "./model";
import type { EstimationInput, Species, SpeciesConfig } from "./types";

const ROOT = resolve(__dirname, "../../../..");
const CASES_DIR = join(ROOT, "shared/estimation-cases");
const CONFIG = parse(
  readFileSync(join(ROOT, "shared/config/species.yaml"), "utf8"),
) as SpeciesConfig;

type Case = {
  name: string;
  description: string;
  input: EstimationInput;
  extra_species: Record<string, Species>;
  expected: unknown;
};

const cases: Case[] = readdirSync(CASES_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), "utf8")) as Case);

const REL_TOL = 1e-9;

/** Compare récursivement ; renvoie la liste des écarts (chemin, attendu, obtenu). */
function diff(expected: unknown, actual: unknown, path = "$", out: string[] = []): string[] {
  if (out.length > 10) return out;
  if (typeof expected === "number" && typeof actual === "number") {
    const tol = REL_TOL * Math.max(1, Math.abs(expected));
    if (Math.abs(expected - actual) > tol)
      out.push(`${path}: attendu ${expected}, obtenu ${actual}`);
    return out;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      out.push(`${path}: longueur ${expected.length} ≠ ${actual.length}`);
      return out;
    }
    expected.forEach((e, i) => diff(e, actual[i], `${path}[${i}]`, out));
    return out;
  }
  if (expected && actual && typeof expected === "object" && typeof actual === "object") {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const k of keys) {
      diff(
        (expected as Record<string, unknown>)[k],
        (actual as Record<string, unknown>)[k],
        `${path}.${k}`,
        out,
      );
    }
    return out;
  }
  if (expected !== actual)
    out.push(`${path}: attendu ${String(expected)}, obtenu ${String(actual)}`);
  return out;
}

describe("parité du modèle d'estimation avec Python", () => {
  it("trouve les cas partagés", () => {
    expect(cases.length).toBeGreaterThanOrEqual(7);
  });

  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const config: SpeciesConfig = {
      ...CONFIG,
      species: { ...CONFIG.species, ...c.extra_species },
    };
    const result = estimate(c.input, config);
    expect(diff(c.expected, result)).toEqual([]);
  });
});
