import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchSpeciesConfig } from "../api/client";
import { estimate } from "../estimation";
import type { EstimationResult, SpeciesConfig } from "../estimation";
import { treeBuffer, useSession } from "../session";
import { useThrottled } from "./useThrottled";

/**
 * Modèle d'estimation recalculé côté client sur les arbres reçus (au fil de l'eau pendant le
 * traitement, puis à chaque changement de paramètre). 50 000 arbres : moins de 50 ms.
 */
export function useLiveEstimate(): EstimationResult | null {
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesConfig,
    staleTime: Infinity,
  });
  const est = useSession((s) => s.estimation);
  const params = useSession((s) => s.params);
  const version = useThrottled(
    useSession((s) => s.treesVersion),
    250,
  );
  return useMemo(() => {
    if (!est || !species.data || !params) return null;
    const v = treeBuffer.view();
    try {
      return estimate(
        {
          trees: {
            height: v.height,
            crown_diameter_m: v.crown,
            regen: Array.from(v.regen, Boolean),
          },
          area_ha: est.area_ha,
          params,
        },
        species.data as unknown as SpeciesConfig,
      );
    } catch {
      return null;
    }
    // version : nouveaux arbres dans treeBuffer (muté hors de React)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [est, species.data, params, version]);
}
