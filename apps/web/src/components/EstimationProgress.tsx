import { nf, stageLabel } from "../lib/labels";
import { ResultsPanel } from "../results/ResultsPanel";
import { useSession } from "../session";

/** Suivi de l'estimation en cours, puis panneau de résultats. */
export function EstimationProgress() {
  const s = useSession((st) => st.stream);
  if (!s) return <p className="text-sm text-mousse">Connexion au serveur…</p>;

  if (s.status === "error") {
    return (
      <p role="alert" className="rounded-md border border-ecorce/40 px-3 py-2 text-sm text-ecorce">
        {s.error}
      </p>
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
        {s.treeCount > 0 && <span className="tabular text-mousse">{nf(s.treeCount)} arbres</span>}
      </div>
      <div
        role="progressbar"
        aria-label="Avancement"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s.pct)}
        className="h-1.5 overflow-hidden rounded-full bg-lichen-3"
      >
        <div className="h-full bg-resine transition-[width]" style={{ width: `${s.pct}%` }} />
      </div>
    </div>
  );
}
