import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ApiError,
  createEstimation,
  fetchSpeciesConfig,
  type EstimationRequest,
} from "../api/client";
import { DownloadIcon, PrintIcon } from "../components/icons";
import { SaveToPortfolio } from "../components/Portfolio";
import type { EstimationResult, PriceRange, SpeciesConfig } from "../estimation";
import { useLiveEstimate } from "../hooks/useLiveEstimate";
import { formatArea } from "../lib/geo";
import { nf } from "../lib/labels";
import { parcelLabel } from "../portfolio";
import { treeBuffer, useSession } from "../session";
import { useStore } from "../store";
import { CategoryBars, HeightHistogram } from "./Bars";
import { downloadText, treesCsv } from "./exportCsv";
import { CONFIDENCE_LABEL, categoryBars, euros, keyIndicators, rangeText } from "./format";

/** Couvert (arbres de plus de 5 m) en dessous duquel la zone est signalée comme peu boisée. */
const SPARSE_COVER = 0.2;

type Tab = "synthese" | "peuplement" | "valeur";
const TABS: { id: Tab; label: string }[] = [
  { id: "synthese", label: "Synthèse" },
  { id: "peuplement", label: "Peuplement" },
  { id: "valeur", label: "Valeur et prix" },
];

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

function Confidence({ r, onAddAge }: { r: EstimationResult; onAddAge: () => void }) {
  const c = r.confidence;
  return (
    <section
      aria-labelledby="conf-title"
      className="rounded-lg border border-line bg-surface-raised px-4 py-3.5"
    >
      <h3 id="conf-title" className="flex items-center gap-2 font-bold">
        <span aria-hidden className={`tracking-tight ${CONF_COLOR[c.level]}`}>
          {CONF_ICON[c.level]}
        </span>
        {CONFIDENCE_LABEL[c.level]}
      </h3>
      {c.reasons.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {c.reasons.map((x) => (
            <li key={x.code}>{x.message}</li>
          ))}
        </ul>
      )}
      {!r.increment_from_age && (
        <button
          type="button"
          onClick={onAddAge}
          className="mt-2 text-sm font-bold text-accent underline underline-offset-2"
        >
          Ajouter l'âge du peuplement
        </button>
      )}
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
      <summary className="cursor-pointer font-bold text-accent">
        Modifier les barèmes ({cfg.price_unit})
      </summary>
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

/** Onglet Peuplement : essence (et nouveau repérage si le groupe change), âge. */
function StandParams({
  cfg,
  detectionGroup,
  ageRef,
}: {
  cfg: SpeciesConfig;
  detectionGroup: string;
  ageRef: React.RefObject<HTMLInputElement | null>;
}) {
  const params = useSession((s) => s.params)!;
  const est = useSession((s) => s.estimation)!;
  const setParams = useSession((s) => s.setParams);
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

  return (
    <section aria-labelledby="stand-title" className="space-y-4">
      <h3 id="stand-title" className="font-bold">
        Ce que tu sais du peuplement
      </h3>
      <label className="block text-sm">
        <span className="mb-1.5 block font-bold">Essence principale</span>
        <select
          value={params.species}
          onChange={(e) => setParams({ species: e.target.value, price_overrides: null })}
          className="w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2.5"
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
            className="rounded-md bg-brand px-3 py-1.5 font-semibold text-on-brand hover:bg-brand/90 disabled:opacity-60"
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
      <div className="text-sm">
        <label htmlFor="stand-age" className="mb-1.5 block font-bold">
          Âge du peuplement
        </label>
        <span className="flex items-center gap-2.5">
          <input
            id="stand-age"
            ref={ageRef}
            type="number"
            min={1}
            max={300}
            value={params.age_years ?? ""}
            onChange={(e) =>
              setParams({ age_years: e.target.value ? Number(e.target.value) : null })
            }
            aria-describedby="stand-age-hint"
            className="tabular w-28 rounded-md border border-line-strong bg-surface-sunken px-3 py-2.5"
          />
          <span className="text-ink-muted">ans, facultatif</span>
        </span>
        <p id="stand-age-hint" className="mt-1.5 text-[13px] text-ink-muted">
          Il affine la croissance annuelle (accroissement).
        </p>
      </div>
    </section>
  );
}

/** Onglet Valeur : prix, catégories, barèmes, part récoltée. */
function ValueParams({
  cfg,
  r,
  bars,
}: {
  cfg: SpeciesConfig;
  r: EstimationResult;
  bars: ReturnType<typeof categoryBars>;
}) {
  const params = useSession((s) => s.params)!;
  const setParams = useSession((s) => s.setParams);
  const resetParams = useSession((s) => s.resetParams);
  const factor = params.price_factor ?? 1;
  const rate = params.harvest_rate ?? 0;
  return (
    <div className="space-y-6">
      <label className="block text-sm">
        <span className="flex justify-between font-bold">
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
          className="mt-1 h-7 w-full accent-[var(--accent)]"
        />
        <span className="flex justify-between text-xs text-ink-muted" aria-hidden>
          <span>Marché bas</span>
          <span>Barèmes</span>
          <span>Marché haut</span>
        </span>
      </label>

      {r.tree_count > 0 && <CategoryBars items={bars} />}
      <PriceTable cfg={cfg} speciesCode={params.species} />

      <label className="block text-sm">
        <span className="flex justify-between font-bold">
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
          className="mt-1 h-7 w-full accent-[var(--accent)]"
        />
        <span
          className="tabular mt-1 block rounded-md bg-surface-sunken px-3 py-2.5"
          aria-live="polite"
        >
          {r.harvest.rate > 0
            ? `Récolte de ${nf(r.harvest.rate * 100)} % : ${nf(r.harvest.volume_m3)} m³, ${rangeText(r.harvest.value)}.`
            : "Fais glisser pour voir ce que rapporterait une éclaircie ou une coupe partielle."}
        </span>
      </label>

      <button
        type="button"
        onClick={resetParams}
        className="text-sm font-semibold text-ink-muted underline underline-offset-2"
      >
        Réinitialiser les réglages
      </button>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-raised px-3.5 py-3">
      <dt className="text-xs font-bold text-ink-muted">{label}</dt>
      <dd className="tabular mt-1 text-xl font-bold">{value}</dd>
      {sub && <dd className="text-xs text-ink-muted">{sub}</dd>}
    </div>
  );
}

/** En-tête des résultats : parcelle, valeur toujours visible, confiance, onglets. */
function Header({ r, children }: { r: EstimationResult; children?: ReactNode }) {
  const est = useSession((s) => s.estimation)!;
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const { label, place } = selection ? parcelLabel(selection) : { label: "Zone", place: null };
  return (
    <div className="shrink-0 border-b border-line bg-surface-raised px-6 pt-4 lg:pt-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="parcel-title" className="font-display text-2xl leading-[30px] font-extrabold">
            {label}
          </h2>
          <p className="text-sm text-ink-muted">
            {[place, formatArea(est.area_ha), r.species_label.toLowerCase()]
              .filter(Boolean)
              .join(", ")}
            <button
              type="button"
              onClick={() => select(null)}
              className="ml-2 font-semibold text-ink underline underline-offset-2"
            >
              Changer
            </button>
          </p>
        </div>
        <SaveToPortfolio r={r} />
      </div>
      {children}
    </div>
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
  const [tab, setTab] = useState<Tab>("synthese");
  const ageRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  if (!r || !cfg)
    return <p className="flex-1 px-6 py-5 text-sm text-ink-muted">Calcul des indicateurs…</p>;

  if (r.tree_count === 0)
    return (
      <>
        <Header r={r} />
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <NoTrees regen={summary?.regen_count ?? 0} />
        </div>
      </>
    );

  const sparse = summary ? summary.canopy_cover < SPARSE_COVER : false;
  const c = r.confidence;
  const goAge = () => {
    setTab("peuplement");
    setTimeout(() => ageRef.current?.focus(), 0);
  };
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const j = (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setTab(TABS[j]!.id);
    tabRefs.current[j]?.focus();
  };

  return (
    <>
      <Header r={r}>
        <section aria-labelledby="value-title" className="mt-4">
          <h3 id="value-title" className="text-[13px] font-semibold text-ink-muted">
            Valeur indicative du bois sur pied
          </h3>
          <p className="kpi">{rangeText(r.value)}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm">
            <span className="tabular">
              Centrale {euros(r.value.central)}, soit {euros(r.value_per_ha.central)}/ha
            </span>
            <button
              type="button"
              onClick={() => setTab("synthese")}
              className={`inline-flex items-center gap-1.5 rounded-pill bg-surface-sunken px-2.5 py-0.5 font-bold ${CONF_COLOR[c.level]}`}
            >
              <span aria-hidden className="tracking-tight">
                {CONF_ICON[c.level]}
              </span>
              {CONFIDENCE_LABEL[c.level]}
            </button>
          </p>
          {r.harvest.rate > 0 && (
            <p className="tabular mt-1 text-sm">
              Récolte de {nf(r.harvest.rate * 100)} % : {nf(r.harvest.volume_m3)} m³,{" "}
              {rangeText(r.harvest.value)}
            </p>
          )}
        </section>
        <div role="tablist" aria-label="Détail des résultats" className="mt-4 -mb-px flex gap-1">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="results-tabpanel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={`border-b-[3px] px-3 py-2.5 text-sm ${
                tab === t.id
                  ? "border-brand font-bold text-ink"
                  : "border-transparent font-semibold text-ink-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Header>

      <div
        id="results-tabpanel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto px-6 py-5"
      >
        {tab === "synthese" && (
          <div className="space-y-5">
            {sparse && summary && (
              <p role="note" className="rounded-md border border-danger/40 px-3 py-2 text-sm">
                Zone peu boisée : les arbres de plus de 5 m ne couvrent que{" "}
                {nf(summary.canopy_cover * 100)} % de la surface. Les montants à l'hectare sont
                faibles pour cette raison.
              </p>
            )}
            <dl className="grid grid-cols-2 gap-2.5">
              {keyIndicators(r).map(([k, v, sub]) => (
                <Kpi key={k} label={k} value={v} sub={sub} />
              ))}
            </dl>
            <Confidence r={r} onAddAge={goAge} />
            <p className="text-xs text-ink-muted">
              Les coefficients (diamètre, volume, croissance, prix) sont des valeurs de départ
              encore à calibrer sur le terrain.
            </p>
          </div>
        )}
        {tab === "peuplement" && (
          <div className="space-y-6">
            {r.height_histogram.counts.length > 0 && (
              <HeightHistogram counts={r.height_histogram.counts} binM={r.height_histogram.bin_m} />
            )}
            <StandParams cfg={cfg} detectionGroup={detectionGroup} ageRef={ageRef} />
          </div>
        )}
        {tab === "valeur" && <ValueParams cfg={cfg} r={r} bars={bars} />}
      </div>

      <div className="shrink-0 border-t border-line bg-surface-raised px-6 py-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              downloadText(`ilana-arbres-${est.parcel_idu ?? "zone"}.csv`, treesCsv(treeBuffer, r))
            }
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface-raised px-3 py-2.5 text-sm font-bold hover:bg-surface-sunken"
          >
            <DownloadIcon size={18} />
            Arbres (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface-raised px-3 py-2.5 text-sm font-bold hover:bg-surface-sunken"
          >
            <PrintIcon size={18} />
            Imprimer le résumé
          </button>
        </div>
      </div>
    </>
  );
}
