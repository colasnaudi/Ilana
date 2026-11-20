import { nf, stageLabel } from "../lib/labels";
import { useSession } from "../session";

/** Suivi de l'estimation en cours. Résultats complets : phase 7 (panneau de résultats). */
export function EstimationProgress() {
  const s = useSession((st) => st.stream);
  if (!s) return <p className="text-sm text-mousse">Connexion au serveur…</p>;
  const ind = s.result?.indicators;

  if (s.status === "error") {
    return (
      <p role="alert" className="rounded-md border border-ecorce/40 px-3 py-2 text-sm text-ecorce">
        {s.error}
      </p>
    );
  }

  if (s.status === "done" && ind) {
    return (
      <div className="space-y-2" aria-live="polite">
        <p className="text-sm text-mousse">Estimation terminée</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-mousse">Arbres</dt>
            <dd className="tabular text-xl font-semibold">{nf(ind.tree_count)}</dd>
          </div>
          <div>
            <dt className="text-mousse">Volume sur pied</dt>
            <dd className="tabular text-xl font-semibold">{nf(ind.volume_m3)} m³</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-mousse">Valeur indicative</dt>
            <dd className="tabular text-xl font-semibold">
              {nf(ind.value.low, 0)} à {nf(ind.value.high, 0)} €
            </dd>
          </div>
        </dl>
      </div>
    );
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
