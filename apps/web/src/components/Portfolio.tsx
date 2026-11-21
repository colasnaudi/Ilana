import { useMutation } from "@tanstack/react-query";
import { ApiError, createEstimation } from "../api/client";
import type { EstimationResult } from "../estimation";
import { bbox, formatArea } from "../lib/geo";
import { nf } from "../lib/labels";
import {
  parcelKey,
  parcelLabel,
  snapshotOf,
  totalsOf,
  usePortfolio,
  type SavedParcel,
} from "../portfolio";
import { downloadText, portfolioCsv } from "../results/exportCsv";
import { CONFIDENCE_LABEL, euros, rangeText } from "../results/format";
import { useSession } from "../session";
import { useStore } from "../store";

const sameSnapshot = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Bouton d'en-tête : ouvre « Mes parcelles », avec le nombre de parcelles gardées. */
export function PortfolioButton() {
  const count = usePortfolio((s) => s.items.length);
  const panel = useStore((s) => s.panel);
  const setPanel = useStore((s) => s.setPanel);
  const open = panel === "portfolio";
  return (
    <button
      type="button"
      aria-pressed={open}
      onClick={() => setPanel(open ? "parcel" : "portfolio")}
      className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold ${
        open ? "bg-brand text-on-brand" : "text-ink hover:bg-surface-sunken"
      }`}
    >
      Mes parcelles
      <span
        className={`tabular rounded-pill px-2 text-xs leading-5 ${
          open ? "bg-on-brand text-brand" : "bg-accent-soft text-ink"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

/** Sous la valeur estimée : garder la parcelle dans « Mes parcelles », ou la mettre à jour. */
export function SaveToPortfolio({ r }: { r: EstimationResult }) {
  const est = useSession((s) => s.estimation)!;
  const params = useSession((s) => s.params)!;
  const done = useSession((s) => s.stream?.status === "done");
  const selection = useStore((s) => s.selection);
  const setPanel = useStore((s) => s.setPanel);
  const items = usePortfolio((s) => s.items);
  const save = usePortfolio((s) => s.save);
  const remove = usePortfolio((s) => s.remove);
  if (!selection || !done) return null;

  const key = parcelKey(selection);
  const saved = items.find((x) => x.key === key);
  const snapshot = snapshotOf(r, est.area_ha);
  // Réouverture = nouvelle estimation (même traitement en cache) : on compare les chiffres.
  const upToDate = saved && sameSnapshot(saved.snapshot, snapshot);
  const others = items.filter((x) => x.key !== key);

  const doSave = () =>
    save({
      key,
      ...parcelLabel(selection),
      selection,
      estimationId: est.id,
      params,
      savedAt: new Date().toISOString(),
      snapshot,
    });

  if (upToDate) {
    const t = totalsOf(items);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-accent-soft px-3 py-2 text-sm">
        <span>
          Dans Mes parcelles.{" "}
          {t.count > 1 && (
            <>
              Total de tes {nf(t.count)} parcelles :{" "}
              <span className="tabular font-semibold">{rangeText(t.value)}</span>.
            </>
          )}
        </span>
        <span className="ml-auto flex gap-3">
          <button
            type="button"
            onClick={() => setPanel("portfolio")}
            className="font-semibold text-accent underline underline-offset-2"
          >
            Voir le total
          </button>
          <button
            type="button"
            onClick={() => remove(key)}
            className="text-ink-muted underline underline-offset-2"
          >
            Retirer
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={doSave}
        className="w-full rounded-md border-2 border-brand px-4 py-2 font-bold text-brand hover:bg-accent-soft"
      >
        {saved ? "Mettre à jour dans Mes parcelles" : "Ajouter à Mes parcelles"}
      </button>
      <p className="text-xs text-ink-muted">
        {saved
          ? "Les réglages ont changé depuis l'ajout : la mise à jour remplace les anciens chiffres."
          : others.length > 0
            ? `Elle s'ajoutera au total de tes ${nf(others.length)} autre${others.length > 1 ? "s" : ""} parcelle${others.length > 1 ? "s" : ""}.`
            : "Garde cette parcelle pour additionner toutes tes terres."}
      </p>
    </div>
  );
}

/** Rouvre une parcelle gardée : même zone et mêmes réglages (traitement repris du cache). */
function useOpenSaved() {
  const select = useStore((s) => s.select);
  const focusOn = useStore((s) => s.focusOn);
  const setPanel = useStore((s) => s.setPanel);
  const notify = useStore((s) => s.notify);
  return useMutation({
    mutationFn: async (p: SavedParcel) => {
      select(p.selection);
      focusOn(bbox(p.selection.geometry));
      setPanel("parcel");
      const est = await createEstimation({
        geometry: p.selection.geometry as never,
        parcel_idu: p.selection.kind === "parcel" ? p.selection.parcel.idu : null,
        params: {
          ...p.params,
          harvest_rate: p.params.harvest_rate ?? 0,
          price_factor: p.params.price_factor ?? 1,
        },
      });
      return { est, params: p.params };
    },
    onSuccess: ({ est, params }) => {
      useSession.getState().start(est);
      useSession.getState().setParams(params);
    },
    onError: (e) =>
      notify({
        tone: "error",
        text: e instanceof ApiError ? e.message : "La parcelle n'a pas pu être rouverte.",
      }),
  });
}

/** Panneau « Mes parcelles » : total des terres, puis la liste. */
export function PortfolioPanel() {
  const items = usePortfolio((s) => s.items);
  const remove = usePortfolio((s) => s.remove);
  const selection = useStore((s) => s.selection);
  const hasEstimation = useSession((s) => s.estimation !== null);
  const current = hasEstimation && selection ? parcelKey(selection) : null;
  const setPanel = useStore((s) => s.setPanel);
  const open = useOpenSaved();
  const t = totalsOf(items);

  return (
    <section aria-labelledby="portfolio-title" className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <h2 id="portfolio-title" className="font-display text-xl font-extrabold">
          Mes parcelles
        </h2>
        <button
          type="button"
          onClick={() => setPanel("parcel")}
          className="rounded-sm px-2 py-1 text-sm text-ink-muted hover:bg-surface-sunken"
        >
          Retour à la parcelle
        </button>
      </div>

      {items.length === 0 ? (
        <div className="space-y-2 text-ink">
          <p>Tu n'as encore gardé aucune parcelle.</p>
          <p className="text-sm text-ink-muted">
            Estime une parcelle, puis choisis « Ajouter à Mes parcelles » sous sa valeur. Ajoute
            ainsi chacune de tes parcelles : Ilana additionne surfaces, arbres, volumes et valeurs.
          </p>
          <p className="text-sm text-ink-muted">
            La liste est gardée dans ce navigateur, sur cet appareil.
          </p>
        </div>
      ) : (
        <>
          <section aria-labelledby="total-title">
            <h3 id="total-title" className="text-sm text-ink-muted">
              Valeur indicative de tes {nf(t.count)} parcelle{t.count > 1 ? "s" : ""}
            </h3>
            <p className="kpi mt-1">{rangeText(t.value)}</p>
            <p className="tabular text-sm">
              Valeur centrale {euros(t.value.central)}
              {t.area_ha > 0 && `, soit ${euros(t.value.central / t.area_ha)} par hectare`}
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
              {(
                [
                  ["Surface totale", formatArea(t.area_ha)],
                  ["Arbres", nf(t.tree_count)],
                  ["Volume sur pied", `${nf(t.volume_m3)} m³`],
                  ["Accroissement", `${nf(t.increment_m3_yr)} m³/an`],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-ink-muted">{k}</dt>
                  <dd className="tabular text-base font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {t.confidence && t.count > 1 && (
              <p className="mt-3 text-xs text-ink-muted">
                {CONFIDENCE_LABEL[t.confidence]} pour le total : c'est le niveau de la parcelle la
                moins sûre. Les fourchettes s'additionnent borne à borne, car les incertitudes
                (coefficients, prix) sont les mêmes pour toutes tes parcelles.
              </p>
            )}
          </section>

          <ul className="divide-y divide-line border-y border-line" aria-label="Parcelles gardées">
            {items.map((p) => (
              <li key={p.key} className="space-y-1 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-semibold">
                    {p.label}
                    {p.key === current && (
                      <span className="ml-2 rounded-sm bg-accent-soft px-1.5 py-0.5 text-xs font-semibold">
                        affichée
                      </span>
                    )}
                  </p>
                  <p className="tabular shrink-0 text-sm font-semibold">
                    {rangeText(p.snapshot.value)}
                  </p>
                </div>
                <p className="tabular text-sm text-ink-muted">
                  {[
                    p.place,
                    formatArea(p.snapshot.area_ha),
                    p.snapshot.species_label,
                    `${nf(p.snapshot.tree_count)} arbres`,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <div className="flex gap-4 pt-1 text-sm">
                  <button
                    type="button"
                    onClick={() => open.mutate(p)}
                    disabled={open.isPending}
                    className="font-semibold text-accent underline underline-offset-2 disabled:opacity-60"
                    aria-label={`Ouvrir ${p.label}${p.place ? `, ${p.place}` : ""}`}
                  >
                    Ouvrir
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(p.key)}
                    className="text-ink-muted underline underline-offset-2"
                    aria-label={`Retirer ${p.label}${p.place ? `, ${p.place}` : ""} de Mes parcelles`}
                  >
                    Retirer
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() =>
                downloadText(
                  `ilana-mes-parcelles-${new Date().toISOString().slice(0, 10)}.csv`,
                  portfolioCsv(items, t),
                )
              }
              className="rounded-md border border-line-strong bg-surface-raised px-3 py-2 text-sm font-semibold hover:bg-surface-sunken"
            >
              Exporter le total (CSV)
            </button>
            <p className="text-xs text-ink-muted">
              Chiffres enregistrés au moment de l'ajout de chaque parcelle. Liste gardée dans ce
              navigateur.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
