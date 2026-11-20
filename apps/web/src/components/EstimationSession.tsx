import { useEffect } from "react";
import { useEstimationStream } from "../hooks/useEstimationStream";
import { useSession } from "../session";

/**
 * Unique connexion WebSocket de l'estimation en cours : les arbres vont dans treeBuffer,
 * l'avancement dans le store de session (lu par le panneau et la scène 3D).
 */
export function EstimationSession() {
  // Les estimations de démonstration (?demo3d) n'existent pas côté serveur.
  const id = useSession((s) => {
    const eid = s.estimation?.id ?? null;
    return eid?.startsWith("demo-") ? null : eid;
  });
  const addTrees = useSession((s) => s.addTrees);
  const setStream = useSession((s) => s.setStream);
  const stream = useEstimationStream(id, addTrees);
  useEffect(() => {
    if (id) setStream(stream);
  }, [id, stream, setStream]);
  // Échec du traitement : retour à la carte (une scène 3D vide n'apprendrait rien).
  const failed = stream.status === "error";
  useEffect(() => {
    if (id && failed) useSession.getState().setView("map");
  }, [id, failed]);
  return null;
}
