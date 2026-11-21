import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import {
  ApiError,
  createEstimation,
  type EstimationOut,
  fetchLimits,
  fetchSpeciesConfig,
  forestCover,
} from "../api/client";
import { areaHa, formatArea } from "../lib/geo";
import { nf } from "../lib/labels";
import { usePortfolio } from "../portfolio";
import { rangeText } from "../results/format";
import { ResultsPanel } from "../results/ResultsPanel";
import { useSession } from "../session";
import { useStore } from "../store";
import { EstimationProgress } from "./EstimationProgress";
import { PencilIcon, PointerIcon, SearchIcon } from "./icons";
import { Steps } from "./Steps";

const FORM_ID = "estimate-form";

/** Corps défilant du panneau, et pied fixe (action principale) quand il y en a une. */
function PanelLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-6 lg:pt-5">{children}</div>
      {footer && (
        <div className="shrink-0 space-y-2 border-t border-line bg-surface-raised px-6 pt-4 pb-4">
          {footer}
        </div>
      )}
    </>
  );
}

function Way({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <li className="flex items-start gap-3.5 rounded-lg border border-line bg-surface-raised p-3.5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-md bg-accent-soft text-ink"
      >
        {icon}
      </span>
      <span>
        <strong className="font-bold">{title}</strong>
        <span className="block text-sm text-ink-muted">{text}</span>
      </span>
    </li>
  );
}

/** Aucune parcelle choisie : les trois façons de la trouver, et les parcelles gardées. */
function EmptyState() {
  const items = usePortfolio((s) => s.items);
  const setPanel = useStore((s) => s.setPanel);
  return (
    <PanelLayout>
      <section aria-labelledby="choose-title" className="space-y-7">
        <div>
          <h2 id="choose-title" className="font-display text-[28px] leading-[34px] font-extrabold">
            Trouve ta parcelle
          </h2>
          <p className="mt-2 text-ink-muted">
            Trois façons de la choisir. L'estimation démarre ensuite en un clic.
          </p>
        </div>
        <ul className="space-y-2.5">
          <Way
            icon={<SearchIcon size={22} />}
            title="Cherche-la"
            text="Commune, adresse ou référence cadastrale dans la barre du haut."
          />
          <Way
            icon={<PointerIcon size={22} />}
            title="Clique sur la carte"
            text="Les limites cadastrales apparaissent en zoomant."
          />
          <Way
            icon={<PencilIcon size={22} />}
            title="Dessine le contour"
            text="Pour un bois qui ne suit pas le cadastre : « Dessiner une zone »."
          />
        </ul>
        {items.length > 0 && (
          <section aria-labelledby="mine-title">
            <div className="flex items-baseline justify-between">
              <h3 id="mine-title" className="font-bold">
                Mes parcelles
              </h3>
              <button
                type="button"
                onClick={() => setPanel("portfolio")}
                className="text-sm font-bold text-accent underline underline-offset-2"
              >
                Voir le total
              </button>
            </div>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {items.map((p) => (
                <li key={p.key} className="flex justify-between gap-3 py-2.5">
                  <span>
                    <span className="font-bold">{p.label}</span>
                    <span className="block text-[13px] text-ink-muted">
                      {[p.place, formatArea(p.snapshot.area_ha)].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="tabular text-sm font-semibold">
                    {rangeText(p.snapshot.value)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </PanelLayout>
  );
}

function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-semibold">
        {value}
        {sub && <span className="block text-xs font-medium text-ink-muted">{sub}</span>}
      </dd>
    </div>
  );
}

function ParcelTitle({ size = "lg" }: { size?: "lg" | "md" }) {
  const selection = useStore((s) => s.selection)!;
  const select = useStore((s) => s.select);
  const parcel = selection.kind === "parcel" ? selection.parcel : null;
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2
          id="parcel-title"
          className={`font-display leading-snug font-extrabold ${size === "lg" ? "text-[28px] leading-[34px]" : "text-2xl"}`}
        >
          {parcel
            ? `Parcelle ${parcel.section.replace(/^0/, "")} ${Number(parcel.numero)}`
            : "Zone dessinée"}
        </h2>
        {parcel && (
          <p className="text-ink-muted">
            {parcel.commune} ({parcel.code_insee})
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => select(null)}
        className="rounded-sm px-2.5 py-1.5 text-sm font-semibold text-ink hover:bg-surface-sunken"
      >
        Changer
      </button>
    </div>
  );
}

export function ParcelPanel() {
  const selection = useStore((s) => s.selection);
  const stream = useSession((s) => s.stream);
  const estimationId = useSession((s) => s.estimation?.id ?? null);
  const startSession = useSession((s) => s.start);
  const selectionSeq = useStore((s) => s.selectionSeq);

  const limits = useQuery({ queryKey: ["limits"], queryFn: fetchLimits, staleTime: Infinity });
  const cover = useQuery({
    queryKey: ["cover", selection?.geometry],
    queryFn: () => forestCover(selection!.geometry),
    enabled: selection !== null,
    staleTime: Infinity,
  });
  const area = useMemo(() => (selection ? areaHa(selection.geometry) : 0), [selection]);
  const tooLarge = limits.data ? area > limits.data.max_area_ha : false;
  const [pending, setPending] = useState(false);

  if (!selection) return <EmptyState />;

  // Résultats : le panneau de résultats a sa propre mise en page (en-tête, onglets, pied).
  if (estimationId && stream?.status === "done") return <ResultsPanel />;

  if (estimationId) {
    return (
      <PanelLayout>
        <div className="space-y-5">
          <Steps
            current={2}
            progress={stream?.status === "error" ? 0 : Math.max(stream?.pct ?? 0, 4)}
          />
          <ParcelTitle size="md" />
          <EstimationProgress />
        </div>
      </PanelLayout>
    );
  }

  const parcel = selection.kind === "parcel" ? selection.parcel : null;
  const shares = cover.data?.cover.shares.filter((s) => s.share >= 0.05) ?? [];

  return (
    <PanelLayout
      footer={
        <>
          <button
            type="submit"
            form={FORM_ID}
            disabled={tooLarge || pending}
            className="w-full rounded-md bg-brand px-4 py-3.5 text-base font-bold text-on-brand hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Envoi…" : "Estimer cette parcelle"}
          </button>
          <p className="text-center text-xs text-ink-muted">
            Une à deux minutes. Les arbres apparaissent au fil du calcul.
          </p>
        </>
      }
    >
      <section aria-labelledby="parcel-title" className="space-y-5">
        <Steps current={1} />
        <ParcelTitle />
        <dl className="divide-y divide-line rounded-lg border border-line bg-surface-raised px-4">
          <Fact
            label="Surface"
            value={formatArea(area)}
            sub={
              parcel?.contenance_m2 != null
                ? `${formatArea(parcel.contenance_m2 / 10_000)} au cadastre`
                : undefined
            }
          />
          <Fact
            label="Peuplement"
            value={
              cover.isPending
                ? "…"
                : cover.isError
                  ? "indisponible"
                  : (shares[0]?.tfv ?? "non renseigné")
            }
            sub="selon la BD Forêt"
          />
        </dl>

        {shares.length > 1 && (
          <ul className="space-y-1 text-sm" aria-label="Composition selon la BD Forêt">
            {shares.map((s) => (
              <li key={s.code_tfv + s.tfv} className="flex items-center gap-2">
                <span
                  className="h-1.5 rounded-pill bg-resin"
                  style={{ width: `${Math.max(4, s.share * 100)}px` }}
                />
                <span className="tabular w-10 text-right text-ink-muted">
                  {nf(s.share * 100)} %
                </span>
                <span>{s.tfv}</span>
              </li>
            ))}
          </ul>
        )}

        {cover.data && !cover.data.is_forest && (
          <p
            role="alert"
            className="rounded-md border border-danger/40 px-3 py-2 text-sm text-danger"
          >
            D'après la BD Forêt, cette zone est surtout non boisée. Le calcul reste possible mais
            risque de compter peu d'arbres.
          </p>
        )}

        <EstimateForm
          key={selectionSeq}
          suggested={cover.data?.suggested_species ?? null}
          tooLargeLimit={tooLarge ? limits.data!.max_area_ha : null}
          onStarted={startSession}
          onPending={setPending}
        />
      </section>
    </PanelLayout>
  );
}

function EstimateForm({
  suggested,
  tooLargeLimit,
  onStarted,
  onPending,
}: {
  suggested: string | null;
  tooLargeLimit: number | null;
  onStarted: (est: EstimationOut) => void;
  onPending: (p: boolean) => void;
}) {
  const selection = useStore((s) => s.selection)!;
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesConfig,
    staleTime: Infinity,
  });
  // Choix explicite de l'utilisateur ; sinon essence suggérée par la BD Forêt, sinon défaut.
  const [chosen, setChosen] = useState<string | null>(null);
  const [age, setAge] = useState("");
  const speciesCode = chosen ?? suggested ?? species.data?.default_species ?? "";

  const start = useMutation({
    mutationFn: () => {
      onPending(true);
      return createEstimation({
        geometry: selection.geometry,
        parcel_idu: selection.kind === "parcel" ? selection.parcel.idu : null,
        params: {
          species: speciesCode,
          age_years: age ? Number(age) : null,
          harvest_rate: 0,
          price_factor: 1,
        },
      });
    },
    onSuccess: (est) => onStarted(est),
    onSettled: () => onPending(false),
  });

  return (
    <form
      id={FORM_ID}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (tooLargeLimit === null && speciesCode) start.mutate();
      }}
    >
      <div>
        <label htmlFor={`${FORM_ID}-species`} className="mb-1.5 block text-sm font-bold">
          Essence principale
        </label>
        <select
          id={`${FORM_ID}-species`}
          value={speciesCode}
          onChange={(e) => setChosen(e.target.value)}
          className="w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2.5"
        >
          {Object.entries(species.data?.species ?? {}).map(([code, sp]) => (
            <option key={code} value={code}>
              {sp.label}
              {code === suggested ? " (BD Forêt)" : ""}
            </option>
          ))}
        </select>
        {suggested && speciesCode === suggested && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink-muted">
            <span className="rounded-sm bg-accent-soft px-1.5 text-xs font-bold text-ink">
              Suggéré
            </span>
            D'après la BD Forêt.
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${FORM_ID}-age`} className="mb-1.5 block text-sm font-bold">
          Âge du peuplement <span className="font-medium text-ink-muted">(facultatif)</span>
        </label>
        <span className="flex items-center gap-2.5">
          <input
            id={`${FORM_ID}-age`}
            type="number"
            min={1}
            max={300}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            aria-describedby={`${FORM_ID}-age-hint`}
            className="tabular w-28 rounded-md border border-line-strong bg-surface-sunken px-3 py-2.5"
          />
          <span className="text-ink-muted">ans</span>
        </span>
        <p id={`${FORM_ID}-age-hint`} className="mt-1.5 text-[13px] text-ink-muted">
          Il affine la croissance annuelle. Sans âge, Ilana prend une fertilité moyenne.
        </p>
      </div>

      {tooLargeLimit !== null && (
        <p role="alert" className="text-sm text-danger">
          La zone dépasse {nf(tooLargeLimit)} ha, la limite actuelle. Dessine une zone plus petite.
        </p>
      )}
      {start.isError && (
        <p role="alert" className="text-sm text-danger">
          {start.error instanceof ApiError
            ? start.error.message
            : "L'estimation n'a pas pu démarrer."}
        </p>
      )}
    </form>
  );
}
