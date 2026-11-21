import { nf, stageLabel } from "../lib/labels";
import { ResultsPanel } from "../results/ResultsPanel";
import { useSession } from "../session";

/** Que faire après une erreur : une consigne par code d'erreur du serveur. */
const ERROR_HINTS: Record<string, string> = {
  no_lidar_coverage:
    "Le LiDAR HD de l'IGN ne couvre pas encore cette zone. Essaie une parcelle voisine ou reviens plus tard : la couverture s'étend chaque année.",
  no_ground_points:
    "Les relevés ne contiennent pas de points au sol ici (plan d'eau, zone masquée). Vérifie le contour de la zone.",
  parcel_too_large: "Dessine une zone plus petite, ou découpe la propriété en plusieurs parcelles.",
  connection_lost:
    "Le calcul continue sur le serveur : recharge la page puis relance l'estimation pour retrouver le résultat.",
  internal: "Réessaie dans quelques minutes. Si le problème persiste, choisis une autre parcelle.",
};

/** Suivi de l'estimation en cours, puis panneau de résultats. */
export function EstimationProgress() {
  const s = useSession((st) => st.stream);
  if (!s) return <p className="text-sm text-ink-muted">Connexion au serveur…</p>;

  if (s.status === "error") {
    const hint = s.errorCode ? ERROR_HINTS[s.errorCode] : undefined;
    return (
      <div role="alert" className="space-y-1 rounded-md border border-danger/40 px-3 py-2 text-sm">
        <p className="font-semibold text-danger">{s.error}</p>
        <p className="text-ink">{hint ?? ERROR_HINTS.internal}</p>
      </div>
    );
  }

  if (s.status === "done") {
    // Indicateurs recalculés côté client (modèle TS), qui suivent les réglages en direct.
    return <ResultsPanel />;
  }

  return (
    <div aria-live="polite" className="space-y-2">
      <div className="flex items-baseline justify-between text-sm">
        <span>{stageLabel(s.stage)}</span>
        {s.treeCount > 0 && (
          <span className="tabular text-ink-muted">{nf(s.treeCount)} arbres</span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label="Avancement"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s.pct)}
        className="h-1.5 overflow-hidden rounded-full bg-line"
      >
        <div className="h-full bg-resin transition-[width]" style={{ width: `${s.pct}%` }} />
      </div>
    </div>
  );
}
