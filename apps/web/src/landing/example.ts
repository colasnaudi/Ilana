/** Parcelle d'exemple de l'accueil (B 141, Escource) : vrais arbres, estimation recalculée. */
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchSpeciesConfig } from "../api/client";
import { estimate, type EstimationResult, type SpeciesConfig } from "../estimation";
import data from "./escource.json";

export type Tree = [x: number, y: number, h: number, crown: number];
export const TREES = data.trees as Tree[];

/** Surface du contour (mètres, formule du lacet), en hectares. */
export const EXAMPLE_AREA_HA = (() => {
  const r = data.outline as number[][];
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    a += (r[j]![0]! + r[i]![0]!) * (r[j]![1]! - r[i]![1]!);
  return Math.abs(a) / 2 / 10_000;
})();

/**
 * Le modèle d'estimation de l'application, appliqué aux arbres de l'exemple avec la
 * configuration servie par l'API : les chiffres de l'accueil suivent les coefficients.
 * Null tant que la configuration n'est pas arrivée (ou si l'API ne répond pas).
 */
export function useExampleEstimate(): EstimationResult | null {
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesConfig,
    staleTime: Infinity,
  });
  return useMemo(() => {
    const cfg = species.data as unknown as SpeciesConfig | undefined;
    if (!cfg) return null;
    const code = cfg.species.pin_maritime ? "pin_maritime" : cfg.default_species;
    try {
      return estimate(
        {
          trees: { height: TREES.map((t) => t[2]), crown_diameter_m: TREES.map((t) => t[3]) },
          area_ha: EXAMPLE_AREA_HA,
          params: { species: code },
        },
        cfg,
      );
    } catch {
      return null;
    }
  }, [species.data]);
}
