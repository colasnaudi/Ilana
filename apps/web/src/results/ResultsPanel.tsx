import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  ApiError,
  createEstimation,
  fetchSpeciesConfig,
  type EstimationRequest,
} from "../api/client";
import type { EstimationResult, PriceRange, SpeciesConfig } from "../estimation";
import { SaveToPortfolio } from "../components/Portfolio";
import { useLiveEstimate } from "../hooks/useLiveEstimate";
import { nf } from "../lib/labels";
import { treeBuffer, useSession } from "../session";
import { CategoryBars, HeightHistogram } from "./Bars";
import { downloadText, treesCsv } from "./exportCsv";
import { CONFIDENCE_LABEL, categoryBars, euros, keyIndicators, rangeText } from "./format";

/** Couvert (arbres de plus de 5 m) en dessous duquel la zone est signalée comme peu boisée. */
const SPARSE_COVER = 0.2;

/** Aucun arbre adulte repéré : explication plutôt qu'une valeur de 0 €. */
function NoTrees({ regen }: { regen: number }) {
  return (
    <section role="status" className="space-y-2">
      <h3 className="text-base font-semibold">Aucun arbre de plus de 5 m repéré</h3>
      <p className="text-sm text-ink">
        Les relevés LiDAR ne montrent pas de peuplement adulte sur cette zone : coupe récente, jeune
        plantation, lande ou terrain non boisé. Aucune valeur de bois sur pied n'est estimée.
      </p>
      {regen > 0 && (
        <p className="text-sm">
          {nf(regen)} jeune{regen > 1 ? "s" : ""} arbre{regen > 1 ? "s" : ""} de 2 à 5 m
          (régénération)
          {regen > 1 ? " ont" : " a"} été repéré{regen > 1 ? "s" : ""}.
        </p>
      )}
      <p className="text-xs text-ink-muted">
        Les relevés datent de l'acquisition LiDAR HD : une plantation plus récente n'y figure pas.
      </p>
    </section>
  );
}

const CONF_ICON: Record<string, string> = { elevee: "●●●", moyenne: "●●○", faible: "●○○" };
/** Couleur d'état d'Ilana, toujours accompagnée du libellé. */
const CONF_COLOR: Record<string, string> = {
  elevee: "text-success",
  moyenne: "text-warning",
  faible: "text-danger",
};

function Confidence({ r }: { r: EstimationResult }) {
  const c = r.confidence;
  return (
    <section aria-labelledby="conf-title" className="space-y-1.5">
      <h3 id="conf-title" className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className={`tracking-tight ${CONF_COLOR[c.level]}`}>
          {CONF_ICON[c.level]}
        </span>
        {CONFIDENCE_LABEL[c.level]}
      </h3>
      {c.reasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink">
          {c.reasons.map((x) => (
            <li key={x.code}>{x.message}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-muted">
        Les coefficients (diamètre, volume, croissance, prix) sont des valeurs de départ encore à
        calibrer sur le terrain.
      </p>
    </section>
  );
}

function PriceTable({ cfg, speciesCode }: { cfg: SpeciesConfig; speciesCode: string }) {
  const params = useSession((s) => s.params)!;
  const setParams = useSession((s) => s.setParams);
  const cats = cfg.species[speciesCode]?.price_categories ?? [];
  const current = (code: string, base: PriceRange) => params.price_overrides?.[code] ?? base;
  const update = (code: string, base: PriceRange, key: keyof PriceRange, raw: string) => {
    const v = Number(raw.replace(",", "."));
    if (!Number.isFinite(v) || v < 0) return;
    setParams({
      price_overrides: {
        ...(params.price_overrides ?? {}),
        [code]: { ...current(code, base), [key]: v },
      },
    });
  };
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Barèmes par catégorie ({cfg.price_unit})</summary>
      <table className="tabular mt-2 w-full">
        <thead>
          <tr className="text-left text-xs text-ink-muted">
            <th className="font-normal">Catégorie</th>
            <th className="text-right font-normal">Bas</th>
            <th className="text-right font-normal">Central</th>
            <th className="text-right font-normal">Haut</th>
          </tr>
        </thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.code}>
              <th scope="row" className="py-0.5 pr-2 text-left font-normal">
                {c.label}
              </th>
              {(["low", "central", "high"] as const).map((k) => (
                <td key={k} className="py-0.5 pl-1">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    aria-label={`${c.label}, prix ${k === "low" ? "bas" : k === "central" ? "central" : "haut"} en euros par mètre cube`}
                    value={current(c.code, c.price)[k]}
                    onChange={(e) => update(c.code, c.price, k, e.target.value)}
                    className="w-full rounded-sm border border-line-strong bg-surface-sunken px-1.5 py-1 text-right"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-ink-muted">
        Valeurs par défaut : ordres de grandeur à vérifier localement.
      </p>
    </details>
  );
}

function Params({ cfg, detectionGroup }: { cfg: SpeciesConfig; detectionGroup: string }) {
  const params = useSession((s) => s.params)!;
  const est = useSession((s) => s.estimation)!;
  const setParams = useSession((s) => s.setParams);
  const resetParams = useSession((s) => s.resetParams);
  const start = useSession((s) => s.start);
  const group = cfg.species[params.species]?.group;
  const rerun = useMutation({
    mutationFn: () =>
      createEstimation({
        geometry: est.geometry as EstimationRequest["geometry"],
        parcel_idu: est.parcel_idu,
        params: {
          ...params,
          harvest_rate: params.harvest_rate ?? 0,
          price_factor: params.price_factor ?? 1,
        },
      }),
    onSuccess: start,
  });
  const factor = params.price_factor ?? 1;
  const rate = params.harvest_rate ?? 0;

  return (
    <section aria-labelledby="params-title" className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h3 id="params-title" className="text-sm font-semibold">
          Ajuster l'estimation
        </h3>
        <button
          type="button"
          onClick={resetParams}
          className="text-xs text-ink-muted underline-offset-2 hover:underline"
        >
          Réinitialiser
        </button>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block">Essence principale</span>
        <select
          value={params.species}
          onChange={(e) => setParams({ species: e.target.value, price_overrides: null })}
          className="w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2"
        >
          {Object.entries(cfg.species).map(([code, sp]) => (
            <option key={code} value={code}>
              {sp.label}
            </option>
          ))}
        </select>
      </label>
      {group && group !== detectionGroup && (
        <div role="note" className="space-y-2 rounded-md border border-danger/40 px-3 py-2 text-sm">
          <p>
            Les arbres ont été repérés avec les réglages des{" "}
            {detectionGroup === "resineux" ? "résineux" : "feuillus"}. Pour des{" "}
            {group === "resineux" ? "résineux" : "feuillus"}, relance le repérage : le comptage peut
            changer.
          </p>
          <button
            type="button"
            onClick={() => rerun.mutate()}
            disabled={rerun.isPending}
            className="rounded-md bg-brand px-3 py-1.5 text-on-brand hover:bg-brand/90 disabled:opacity-60"
          >
            {rerun.isPending ? "Envoi…" : "Relancer le repérage"}
          </button>
          {rerun.isError && (
            <p role="alert" className="text-danger">
              {rerun.error instanceof ApiError
                ? rerun.error.message
                : "Le traitement n'a pas pu démarrer."}
            </p>
          )}
        </div>
      )}

      <label className="block text-sm">
        <span className="mb-1 block">Âge du peuplement</span>
        <span className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={300}
            value={params.age_years ?? ""}
            onChange={(e) =>
              setParams({ age_years: e.target.value ? Number(e.target.value) : null })
            }
            className="tabular w-24 rounded-md border border-line-strong bg-surface-sunken px-3 py-2"
          />
          <span className="text-ink-muted">ans, facultatif</span>
        </span>
      </label>

      <label className="block text-sm">
        <span className="mb-1 flex justify-between">
          <span>Prix du bois</span>
          <span className="tabular">{nf(factor * 100)} % des barèmes</span>
        </span>
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.05}
          value={factor}
          onChange={(e) => setParams({ price_factor: Number(e.target.value) })}
          className="w-full accent-[var(--accent)]"
        />
      </label>
      <PriceTable cfg={cfg} speciesCode={params.species} />

      <label className="block text-sm">
        <span className="mb-1 flex justify-between">
          <span>Part du volume récoltée</span>
          <span className="tabular">{nf(rate * 100)} %</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={rate}
          onChange={(e) => setParams({ harvest_rate: Number(e.target.value) })}
          className="w-full accent-[var(--accent)]"
        />
      </label>
    </section>
  );
}

export function ResultsPanel() {
  const r = useLiveEstimate();
  const est = useSession((s) => s.estimation)!;
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesConfig,
    staleTime: Infinity,
  });
  const cfg = species.data as unknown as SpeciesConfig | undefined;
  const detectionGroup = cfg?.species[est.params.species]?.group ?? "resineux";
  const bars = useMemo(() => (r ? categoryBars(r, cfg) : []), [r, cfg]);
  const summary = useSession((s) => s.stream?.result?.summary ?? null);
  if (!r || !cfg) return <p className="text-sm text-ink-muted">Calcul des indicateurs…</p>;
  if (r.tree_count === 0)
    return (
      <div className="space-y-4">
        <NoTrees regen={summary?.regen_count ?? 0} />
        <SaveToPortfolio r={r} />
      </div>
    );
  const harvest = r.harvest;
  const sparse = summary ? summary.canopy_cover < SPARSE_COVER : false;

  return (
    <div className="space-y-6">
      <section aria-labelledby="value-title">
        <h3 id="value-title" className="text-sm text-ink-muted">
          Valeur indicative du bois sur pied
        </h3>
        <p className="kpi mt-1">{rangeText(r.value)}</p>
        <p className="tabular text-sm text-ink">
          Valeur centrale {euros(r.value.central)}, soit {euros(r.value_per_ha.central)} par hectare
        </p>
        {harvest.rate > 0 && (
          <p className="tabular mt-2 text-sm">
            Récolte de {nf(harvest.rate * 100)} % : {nf(harvest.volume_m3)} m³,{" "}
            {rangeText(harvest.value)}
          </p>
        )}
      </section>

      <SaveToPortfolio r={r} />

      {sparse && summary && (
        <p role="note" className="rounded-md border border-danger/40 px-3 py-2 text-sm">
          Zone peu boisée : les arbres de plus de 5 m ne couvrent que{" "}
          {nf(summary.canopy_cover * 100)} % de la surface. Les montants à l'hectare sont faibles
          pour cette raison.
        </p>
      )}

      <Confidence r={r} />

      <section aria-labelledby="ind-title">
        <h3 id="ind-title" className="sr-only">
          Indicateurs
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {keyIndicators(r).map(([k, v, sub]) => (
            <div key={k}>
              <dt className="text-xs text-ink-muted">{k}</dt>
              <dd className="tabular text-base font-semibold">{v}</dd>
              {sub && <dd className="text-xs text-ink-muted">{sub}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {r.height_histogram.counts.length > 0 && (
        <HeightHistogram counts={r.height_histogram.counts} binM={r.height_histogram.bin_m} />
      )}
      {r.tree_count > 0 && <CategoryBars items={bars} />}

      <Params cfg={cfg} detectionGroup={detectionGroup} />

      <section aria-labelledby="export-title" className="space-y-2">
        <h3 id="export-title" className="text-sm font-semibold">
          Exporter
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadText(`ilana-arbres-${est.parcel_idu ?? "zone"}.csv`, treesCsv(treeBuffer, r))
            }
            className="rounded-md border border-line-strong bg-surface-raised px-3 py-2 text-sm font-semibold hover:bg-surface-sunken"
          >
            Arbres (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md border border-line-strong bg-surface-raised px-3 py-2 text-sm font-semibold hover:bg-surface-sunken"
          >
            Imprimer le résumé
          </button>
        </div>
      </section>
    </div>
  );
}
