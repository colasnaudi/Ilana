import { nf, stageLabel } from "../lib/labels";
import { useSession } from "../session";
import { CheckIcon } from "./icons";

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

/** Étapes montrées à l'utilisateur, et les étapes du serveur qu'elles regroupent. */
const STEPS: { label: string; stages: string[] }[] = [
  { label: "Préparation de la zone", stages: ["file", "emprise"] },
  { label: "Relevés LiDAR de l'IGN", stages: ["telechargement"] },
  { label: "Relief du sol et hauteur des cimes", stages: ["mnt", "mns", "mnh"] },
  { label: "Repérage des arbres", stages: ["detection"] },
  { label: "Volume et valeur", stages: ["termine"] },
];

/** Suivi du calcul en direct : arbres comptés au fil de l'eau, étapes nommées. */
export function EstimationProgress() {
  const s = useSession((st) => st.stream);
  const clear = useSession((st) => st.clear);
  if (!s) return <p className="text-sm text-ink-muted">Connexion au serveur…</p>;

  if (s.status === "error") {
    const hint = s.errorCode ? ERROR_HINTS[s.errorCode] : undefined;
    return (
      <div
        role="alert"
        className="space-y-1 rounded-lg border border-danger/40 bg-surface-raised px-4 py-3 text-sm"
      >
        <p className="font-semibold text-danger">{s.error}</p>
        <p className="text-ink">{hint ?? ERROR_HINTS.internal}</p>
        <button
          type="button"
          onClick={clear}
          className="mt-2 rounded-md border border-line-strong bg-surface-raised px-3 py-1.5 font-bold hover:bg-surface-sunken"
        >
          Revenir à la zone
        </button>
      </div>
    );
  }

  const idx = Math.max(
    0,
    STEPS.findIndex((st) => st.stages.includes(s.stage ?? "file")),
  );

  return (
    <div className="space-y-5">
      <section aria-labelledby="live-title" className="rounded-lg bg-night p-5 text-on-brand">
        <h3 id="live-title" className="text-[13px] font-bold text-[#B8C7B5]">
          Arbres repérés jusqu'ici
        </h3>
        <p className="tabular mt-1 text-[40px] leading-[44px] font-bold" aria-live="polite">
          {nf(s.treeCount)}
        </p>
        <div
          role="progressbar"
          aria-label="Avancement"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(s.pct)}
          className="mt-3.5 h-1.5 overflow-hidden rounded-pill bg-[#2A4234]"
        >
          <div className="h-full bg-canopy-2 transition-[width]" style={{ width: `${s.pct}%` }} />
        </div>
        <p className="mt-2 text-[13px] text-[#B8C7B5]">
          {stageLabel(s.stage)}, {nf(s.pct)} %.
          {s.treeCount > 0 && " La parcelle se remplit dans la vue 3D."}
        </p>
      </section>

      <ol aria-label="Avancement du calcul" className="space-y-0.5">
        {STEPS.map((st, i) => {
          const done = i < idx;
          const now = i === idx;
          return (
            <li
              key={st.label}
              aria-current={now ? "step" : undefined}
              className={`flex items-center gap-3 py-1.5 ${now ? "font-bold" : ""} ${!done && !now ? "text-ink-muted" : ""}`}
            >
              {done ? (
                <span
                  aria-hidden
                  className="grid size-6 place-items-center rounded-pill bg-accent-soft text-ink"
                >
                  <CheckIcon size={14} />
                </span>
              ) : now ? (
                <span
                  aria-hidden
                  className="size-6 animate-spin rounded-pill border-[3px] border-brand border-r-line"
                />
              ) : (
                <span aria-hidden className="size-6 rounded-pill border-2 border-line" />
              )}
              <span className="flex-1">{st.label}</span>
              <span className="text-[13px] font-medium text-ink-muted">
                {done ? "Fait" : now ? "En cours" : "À suivre"}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="rounded-lg border border-dashed border-line-strong p-4">
        <p className="text-[13px] text-ink-muted">Valeur indicative du bois sur pied</p>
        <div aria-hidden className="mt-2 h-[30px] w-[70%] rounded-sm bg-line" />
        <p className="mt-2 text-[13px] text-ink-muted">
          Elle s'affiche à la fin du repérage, avec l'indice de confiance.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-64 text-xs text-ink-muted">
          Tu peux fermer la page : le calcul continue, et relancer l'estimation retrouve le
          résultat.
        </p>
        <button
          type="button"
          onClick={clear}
          className="rounded-md border border-line-strong bg-surface-raised px-3.5 py-2 text-sm font-bold hover:bg-surface-sunken"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}
