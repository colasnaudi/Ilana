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
import { CheckIcon, DownloadIcon, PlusIcon } from "./icons";

const sameSnapshot = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const CONF_SHORT: Record<string, string> = {
  elevee: "Élevée",
  moyenne: "Moyenne",
  faible: "Faible",
};
const CONF_TEXT: Record<string, string> = {
  elevee: "text-success",
  moyenne: "text-warning",
  faible: "text-danger",
};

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
      className={`flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-bold ${
        open ? "bg-brand text-on-brand" : "border border-line text-ink hover:bg-surface-sunken"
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

/** En tête des résultats : garder la parcelle, la mettre à jour, ou ouvrir le total. */
export function SaveToPortfolio({ r }: { r: EstimationResult }) {
  const est = useSession((s) => s.estimation)!;
  const params = useSession((s) => s.params)!;
  const done = useSession((s) => s.stream?.status === "done");
  const selection = useStore((s) => s.selection);
  const setPanel = useStore((s) => s.setPanel);
  const items = usePortfolio((s) => s.items);
  const save = usePortfolio((s) => s.save);
  if (!selection || !done) return null;

  const key = parcelKey(selection);
  const saved = items.find((x) => x.key === key);
  const snapshot = snapshotOf(r, est.area_ha);
  // Réouverture = nouvelle estimation (même traitement en cache) : on compare les chiffres.
  const upToDate = saved && sameSnapshot(saved.snapshot, snapshot);

  if (upToDate) {
    return (
      <button
        type="button"
        onClick={() => setPanel("portfolio")}
        title="Voir le total de Mes parcelles"
        className="flex shrink-0 items-center gap-1.5 rounded-md bg-accent-soft px-3 py-2 text-sm font-bold whitespace-nowrap text-ink"
      >
        <CheckIcon size={16} />
        Dans Mes parcelles
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() =>
        save({
          key,
          ...parcelLabel(selection),
          selection,
          estimationId: est.id,
          params,
          savedAt: new Date().toISOString(),
          snapshot,
        })
      }
      title={
        saved
          ? "Les réglages ont changé depuis l'ajout : la mise à jour remplace les anciens chiffres."
          : "Garde cette parcelle pour additionner toutes tes terres."
      }
      className="shrink-0 rounded-md border-2 border-brand bg-surface-raised px-3 py-1.5 text-sm font-bold whitespace-nowrap text-brand hover:bg-accent-soft"
    >
      {saved ? "Mettre à jour Mes parcelles" : "Ajouter à Mes parcelles"}
    </button>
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

const th = "px-2 py-3 text-left text-xs font-bold text-ink-muted border-b border-line";
const td = "px-2 py-3.5 border-b border-line";

/** Écran « Mes parcelles » : total des terres, tableau des parcelles, export. */
export function PortfolioPage() {
  const items = usePortfolio((s) => s.items);
  const remove = usePortfolio((s) => s.remove);
  const selection = useStore((s) => s.selection);
  const hasEstimation = useSession((s) => s.estimation !== null);
  const current = hasEstimation && selection ? parcelKey(selection) : null;
  const setPanel = useStore((s) => s.setPanel);
  const open = useOpenSaved();
  const t = totalsOf(items);
  const placeOf = (p: SavedParcel) => `${p.label}${p.place ? `, ${p.place}` : ""}`;

  return (
    <div
      aria-labelledby="portfolio-title"
      role="region"
      className="space-y-6 px-5 py-6 lg:px-8 lg:py-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="portfolio-title"
            className="font-display text-[32px] leading-[38px] font-extrabold lg:text-[40px] lg:leading-[46px]"
          >
            Mes parcelles
          </h2>
          <p className="mt-1 text-ink-muted">
            Le total de tes terres, recalculé à chaque ajout. Liste gardée dans ce navigateur.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadText(
                  `ilana-mes-parcelles-${new Date().toISOString().slice(0, 10)}.csv`,
                  portfolioCsv(items, t),
                )
              }
              className="flex items-center gap-2 rounded-md border border-line-strong bg-surface-raised px-3.5 py-2.5 text-sm font-bold hover:bg-surface-sunken"
            >
              <DownloadIcon size={18} />
              Exporter le total (CSV)
            </button>
          )}
          <button
            type="button"
            onClick={() => setPanel("parcel")}
            className="flex items-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-bold text-on-brand hover:bg-brand/90"
          >
            <PlusIcon size={18} />
            {items.length ? "Ajouter une parcelle" : "Estimer une parcelle"}
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="max-w-xl space-y-2 rounded-xl border border-line bg-surface-raised p-6">
          <p className="font-bold">Tu n'as encore gardé aucune parcelle.</p>
          <p className="text-ink-muted">
            Estime une parcelle, puis choisis « Ajouter à Mes parcelles » en tête des résultats.
            Ajoute ainsi chacune de tes parcelles : Ilana additionne surfaces, arbres, volumes et
            valeurs.
          </p>
        </div>
      ) : (
        <>
          <section
            aria-labelledby="total-title"
            className="flex flex-wrap items-center gap-x-10 gap-y-6 rounded-xl border border-line bg-surface-raised p-6 shadow-sm"
          >
            <div className="min-w-64 flex-1">
              <h3 id="total-title" className="text-[13px] font-semibold text-ink-muted">
                {t.count > 1
                  ? `Valeur indicative de tes ${nf(t.count)} parcelles`
                  : "Valeur indicative de ta parcelle"}
              </h3>
              <p className="kpi whitespace-nowrap">{rangeText(t.value)}</p>
              <p className="tabular mt-1 text-sm">
                Valeur centrale {euros(t.value.central)}
                {t.area_ha > 0 && `, soit ${euros(t.value.central / t.area_ha)} par hectare`}
              </p>
            </div>
            <dl className="grid flex-[2] basis-96 grid-cols-2 gap-4 sm:grid-cols-4">
              {(
                [
                  ["Surface totale", formatArea(t.area_ha)],
                  ["Arbres", nf(t.tree_count)],
                  ["Volume sur pied", `${nf(t.volume_m3)} m³`],
                  ["Accroissement", `${nf(t.increment_m3_yr)} m³/an`],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-bold text-ink-muted">{k}</dt>
                  <dd className="tabular mt-0.5 text-xl font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            {t.confidence && t.count > 1 && (
              <p className="basis-full border-t border-line pt-3.5 text-[13px] text-ink-muted">
                <span className={`font-bold ${CONF_TEXT[t.confidence]}`}>
                  {CONFIDENCE_LABEL[t.confidence]}
                </span>{" "}
                pour le total : c'est le niveau de la parcelle la moins sûre. Les fourchettes
                s'additionnent borne à borne, car les incertitudes (coefficients, prix) sont les
                mêmes pour toutes tes parcelles.
              </p>
            )}
          </section>

          <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
            <table className="tabular w-full min-w-[720px] border-collapse text-sm">
              <caption className="sr-only">Parcelles gardées</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${th} pl-4`}>
                    Parcelle
                  </th>
                  <th scope="col" className={th}>
                    Surface
                  </th>
                  <th scope="col" className={th}>
                    Essence
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Arbres
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Volume
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Valeur
                  </th>
                  <th scope="col" className={th}>
                    Confiance
                  </th>
                  <th scope="col" className={`${th} pr-4`}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody aria-label="Parcelles gardées">
                {items.map((p) => (
                  <tr key={p.key} className="hover:bg-surface">
                    <th scope="row" className={`${td} pl-4 text-left font-normal`}>
                      <span className="font-bold">{p.label}</span>
                      {p.key === current && (
                        <span className="ml-2 rounded-sm bg-accent-soft px-1.5 py-0.5 text-xs font-bold">
                          affichée
                        </span>
                      )}
                      {p.place && <span className="block text-xs text-ink-muted">{p.place}</span>}
                    </th>
                    <td className={td}>{formatArea(p.snapshot.area_ha)}</td>
                    <td className={td}>{p.snapshot.species_label}</td>
                    <td className={`${td} text-right`}>{nf(p.snapshot.tree_count)}</td>
                    <td className={`${td} text-right`}>{nf(p.snapshot.volume_m3)} m³</td>
                    <td className={`${td} text-right font-bold whitespace-nowrap`}>
                      {rangeText(p.snapshot.value)}
                    </td>
                    <td className={`${td} font-semibold ${CONF_TEXT[p.snapshot.confidence]}`}>
                      {CONF_SHORT[p.snapshot.confidence]}
                    </td>
                    <td className={`${td} pr-4 text-right whitespace-nowrap`}>
                      <button
                        type="button"
                        onClick={() => open.mutate(p)}
                        disabled={open.isPending}
                        aria-label={`Ouvrir ${placeOf(p)}`}
                        className="mr-3 font-bold text-accent underline underline-offset-2 disabled:opacity-60"
                      >
                        Ouvrir
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(p.key)}
                        aria-label={`Retirer ${placeOf(p)} de Mes parcelles`}
                        className="text-ink-muted underline underline-offset-2"
                      >
                        Retirer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-surface-sunken font-bold">
                  <th scope="row" className="px-2 py-3.5 pl-4 text-left">
                    Total
                  </th>
                  <td className="px-2 py-3.5">{formatArea(t.area_ha)}</td>
                  <td className="px-2 py-3.5" />
                  <td className="px-2 py-3.5 text-right">{nf(t.tree_count)}</td>
                  <td className="px-2 py-3.5 text-right">{nf(t.volume_m3)} m³</td>
                  <td className="px-2 py-3.5 text-right whitespace-nowrap">{rangeText(t.value)}</td>
                  <td className={`px-2 py-3.5 ${t.confidence ? CONF_TEXT[t.confidence] : ""}`}>
                    {t.confidence ? CONF_SHORT[t.confidence] : ""}
                  </td>
                  <td className="px-2 py-3.5 pr-4" />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-ink-muted">
            <strong className="text-ink">Estimation indicative.</strong> Chiffres enregistrés à
            l'ajout de chaque parcelle ; ouvre une parcelle pour les recalculer avec d'autres prix.
          </p>
        </>
      )}
    </div>
  );
}
