import { useEffect, useRef, useState } from "react";
import {
  estimationSocketUrl,
  type EstimationEvent,
  type EstimationOut,
  type TreesBatch,
} from "../api/client";

export type StreamState = {
  status: "connecting" | "running" | "done" | "error";
  stage: string | null;
  pct: number;
  treeCount: number;
  /** Le MNT est disponible (GET /terrain). */
  terrainReady: boolean;
  result: EstimationOut | null;
  error: string | null;
  /** Code stable de l'erreur (no_lidar_coverage, parcel_too_large, internal…). */
  errorCode: string | null;
};

const INITIAL: StreamState = {
  status: "connecting",
  stage: null,
  pct: 0,
  treeCount: 0,
  terrainReady: false,
  result: null,
  error: null,
  errorCode: null,
};

/**
 * Suit une estimation par WebSocket. Les lots d'arbres sont passés à `onTrees` (la scène 3D
 * les ajoute au fil de l'eau) ; l'état React ne garde que le compteur, pour rester léger.
 */
export function useEstimationStream(
  id: string | null,
  onTrees?: (batch: TreesBatch) => void,
): StreamState {
  // L'état est rattaché à l'identifiant suivi : changer d'estimation repart de zéro sans
  // remise à zéro explicite dans un effet.
  const [state, setState] = useState<StreamState & { id: string | null }>({ ...INITIAL, id });
  const onTreesRef = useRef(onTrees);
  useEffect(() => {
    onTreesRef.current = onTrees;
  }, [onTrees]);

  useEffect(() => {
    if (!id) return;
    const update = (fn: (s: StreamState) => Partial<StreamState>) =>
      setState((prev) => {
        const base = prev.id === id ? prev : { ...INITIAL, id };
        return { ...base, ...fn(base) };
      });
    let closedByUs = false;
    let finished = false;
    const ws = new WebSocket(estimationSocketUrl(id));
    ws.onmessage = (msg) => {
      const ev = JSON.parse(msg.data as string) as EstimationEvent;
      if (ev.type === "progress") {
        update(() => ({ status: "running", stage: ev.stage, pct: ev.pct }));
      } else if (ev.type === "terrain") {
        update(() => ({ terrainReady: true }));
      } else if (ev.type === "trees") {
        onTreesRef.current?.(ev.batch);
        update((s) => ({ status: "running", treeCount: s.treeCount + ev.batch.id.length }));
      } else if (ev.type === "done") {
        finished = true;
        update(() => ({ status: "done", stage: "termine", pct: 100, result: ev.summary }));
      } else if (ev.type === "error") {
        finished = true;
        update(() => ({ status: "error", error: ev.message, errorCode: ev.code ?? null }));
      }
    };
    ws.onclose = () => {
      if (!closedByUs && !finished) {
        update(() => ({
          status: "error",
          errorCode: "connection_lost",
          error:
            "La connexion au serveur a été interrompue. Rechargez la page pour reprendre le suivi.",
        }));
      }
    };
    return () => {
      closedByUs = true;
      ws.close();
    };
  }, [id]);

  return state.id === id ? state : { ...INITIAL };
}
