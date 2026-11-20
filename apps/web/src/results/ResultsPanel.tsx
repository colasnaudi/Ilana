import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  ApiError,
  createEstimation,
  fetchSpeciesConfig,
  type EstimationRequest,
} from "../api/client";
import type { EstimationResult, PriceRange, SpeciesConfig } from "../estimation";
import { useLiveEstimate } from "../hooks/useLiveEstimate";
import { nf } from "../lib/labels";
import { treeBuffer, useSession } from "../session";
import { CategoryBars, HeightHistogram } from "./Bars";
import { downloadText, treesCsv } from "./exportCsv";
import { CONFIDENCE_LABEL, categoryBars, euros, keyIndicators, rangeText } from "./format";

const CONF_ICON: Record<string, string> = { elevee: "●●●", moyenne: "●●○", faible: "●○○" };

function Confidence({ r }: { r: EstimationResult }) {
  const c = r.confidence;
  return (
    <section aria-labelledby="conf-title" className="space-y-1.5">
      <h3 id="conf-title" className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className="tracking-tight text-pin">
          {CONF_ICON[c.level]}
        </span>
        {CONFIDENCE_LABEL[c.level]}
      </h3>
      {c.reasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-ombre-2">
          {c.reasons.map((x) => (
            <li key={x.code}>{x.message}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-mousse">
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
          <tr className="text-left text-xs text-mousse">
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
                    className="w-full rounded border border-lichen-3 bg-white px-1.5 py-1 text-right"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-mousse">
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
          className="text-xs text-mousse underline-offset-2 hover:underline"
        >
          Réinitialiser
        </button>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block">Essence principale</span>
        <select
          value={params.species}
          onChange={(e) => setParams({ species: e.target.value, price_overrides: null })}
          className="w-full rounded-md border border-lichen-3 bg-white px-3 py-2"
        >
          {Object.entries(cfg.species).map(([code, sp]) => (
            <option key={code} value={code}>
              {sp.label}
            </option>
          ))}
        </select>
      </label>
      {group && group !== detectionGroup && (
        <div role="note" className="space-y-2 rounded-md border border-ecorce/40 px-3 py-2 text-sm">
          <p>
            Les arbres ont été repérés avec les réglages des{" "}
            {detectionGroup === "resineux" ? "résineux" : "feuillus"}. Pour des{" "}
            {group === "resineux" ? "résineux" : "feuillus"}, relancez le repérage : le comptage
            peut changer.
          </p>
          <button
            type="button"
            onClick={() => rerun.mutate()}
            disabled={rerun.isPending}
            className="rounded-md bg-ombre px-3 py-1.5 text-lichen hover:bg-ombre-2 disabled:opacity-60"
          >
            {rerun.isPending ? "Envoi…" : "Relancer le repérage"}
          </button>
          {rerun.isError && (
            <p role="alert" className="text-ecorce">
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
            className="tabular w-24 rounded-md border border-lichen-3 bg-white px-3 py-2"
          />
          <span className="text-mousse">ans, facultatif</span>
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
          className="w-full accent-[var(--color-pin)]"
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
          className="w-full accent-[var(--color-pin)]"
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
  if (!r || !cfg) return <p className="text-sm text-mousse">Calcul des indicateurs…</p>;
  const harvest = r.harvest;

  return (
    <div className="space-y-6">
      <section aria-labelledby="value-title">
        <h3 id="value-title" className="text-sm text-mousse">
          Valeur indicative du bois sur pied
        </h3>
        <p className="tabular text-[1.7rem] leading-tight font-semibold">{rangeText(r.value)}</p>
        <p className="tabular text-sm text-ombre-2">
          Valeur centrale {euros(r.value.central)}, soit {euros(r.value_per_ha.central)} par hectare
        </p>
        {harvest.rate > 0 && (
          <p className="tabular mt-2 text-sm">
            Récolte de {nf(harvest.rate * 100)} % : {nf(harvest.volume_m3)} m³,{" "}
            {rangeText(harvest.value)}
          </p>
        )}
      </section>

      <Confidence r={r} />

      <section aria-labelledby="ind-title">
        <h3 id="ind-title" className="sr-only">
          Indicateurs
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {keyIndicators(r).map(([k, v, sub]) => (
            <div key={k}>
              <dt className="text-xs text-mousse">{k}</dt>
              <dd className="tabular text-base font-semibold">{v}</dd>
              {sub && <dd className="text-xs text-mousse">{sub}</dd>}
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
              downloadText(`sylva-arbres-${est.parcel_idu ?? "zone"}.csv`, treesCsv(treeBuffer, r))
            }
            className="rounded-md border border-lichen-3 bg-white px-3 py-2 text-sm hover:bg-lichen-2"
          >
            Arbres (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md border border-lichen-3 bg-white px-3 py-2 text-sm hover:bg-lichen-2"
          >
            Imprimer le résumé
          </button>
        </div>
      </section>
    </div>
  );
}
