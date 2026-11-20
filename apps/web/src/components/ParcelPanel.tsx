import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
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
import { useSession } from "../session";
import { useStore } from "../store";
import { EstimationProgress } from "./EstimationProgress";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-mousse">{label}</dt>
      <dd className="tabular text-right">{children}</dd>
    </div>
  );
}

export function ParcelPanel() {
  const selection = useStore((s) => s.selection);
  const estimationId = useSession((s) => s.estimation?.id ?? null);
  const startSession = useSession((s) => s.start);
  const select = useStore((s) => s.select);

  const limits = useQuery({ queryKey: ["limits"], queryFn: fetchLimits, staleTime: Infinity });
  const cover = useQuery({
    queryKey: ["cover", selection?.geometry],
    queryFn: () => forestCover(selection!.geometry),
    enabled: selection !== null,
    staleTime: Infinity,
  });

  const area = useMemo(() => (selection ? areaHa(selection.geometry) : 0), [selection]);
  const tooLarge = limits.data ? area > limits.data.max_area_ha : false;

  const selectionSeq = useStore((s) => s.selectionSeq);

  if (!selection) {
    return (
      <section aria-labelledby="choose-title" className="space-y-3">
        <h2 id="choose-title" className="text-lg font-semibold">
          Choisissez une parcelle
        </h2>
        <ul className="space-y-2 text-ombre-2">
          <li>Cherchez la commune, puis indiquez la section et le numéro cadastral.</li>
          <li>Ou zoomez sur la carte et cliquez sur la parcelle.</li>
          <li>Ou dessinez le contour d'un bois qui ne suit pas le cadastre.</li>
        </ul>
      </section>
    );
  }

  const parcel = selection.kind === "parcel" ? selection.parcel : null;
  const shares = cover.data?.cover.shares.filter((s) => s.share >= 0.05) ?? [];

  return (
    <section aria-labelledby="parcel-title" className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="parcel-title" className="text-lg leading-snug font-semibold">
            {parcel
              ? `Parcelle ${parcel.section.replace(/^0/, "")} ${Number(parcel.numero)}`
              : "Zone dessinée"}
          </h2>
          {parcel && (
            <p className="text-sm text-mousse">
              {parcel.commune} ({parcel.code_insee})
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => select(null)}
          className="rounded px-2 py-1 text-sm text-mousse hover:bg-lichen-2"
        >
          Changer
        </button>
      </div>

      <dl className="divide-y divide-lichen-3 border-y border-lichen-3 text-sm">
        <Row label="Surface">{formatArea(area)}</Row>
        {parcel?.contenance_m2 != null && (
          <Row label="Surface au cadastre">{formatArea(parcel.contenance_m2 / 10_000)}</Row>
        )}
        <Row label="Peuplement (BD Forêt)">
          {cover.isPending
            ? "…"
            : cover.isError
              ? "indisponible"
              : (shares[0]?.tfv ?? "non renseigné")}
        </Row>
      </dl>

      {shares.length > 1 && (
        <ul className="space-y-1 text-sm" aria-label="Composition selon la BD Forêt">
          {shares.map((s) => (
            <li key={s.code_tfv + s.tfv} className="flex items-center gap-2">
              <span
                className="h-1.5 rounded-full bg-mousse"
                style={{ width: `${Math.max(4, s.share * 100)}px` }}
              />
              <span className="tabular w-10 text-right text-mousse">{nf(s.share * 100)} %</span>
              <span>{s.tfv}</span>
            </li>
          ))}
        </ul>
      )}

      {cover.data && !cover.data.is_forest && (
        <p
          role="alert"
          className="rounded-md border border-ecorce/40 px-3 py-2 text-sm text-ecorce"
        >
          D'après la BD Forêt, cette zone est surtout non boisée. Le calcul reste possible mais
          risque de compter peu d'arbres.
        </p>
      )}

      {!estimationId && (
        <EstimateForm
          key={selectionSeq}
          suggested={cover.data?.suggested_species ?? null}
          tooLargeLimit={tooLarge ? limits.data!.max_area_ha : null}
          onStarted={startSession}
        />
      )}

      {estimationId && <EstimationProgress />}
    </section>
  );
}

function EstimateForm({
  suggested,
  tooLargeLimit,
  onStarted,
}: {
  suggested: string | null;
  tooLargeLimit: number | null;
  onStarted: (est: EstimationOut) => void;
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
    mutationFn: () =>
      createEstimation({
        geometry: selection.geometry,
        parcel_idu: selection.kind === "parcel" ? selection.parcel.idu : null,
        params: {
          species: speciesCode,
          age_years: age ? Number(age) : null,
          harvest_rate: 0,
          price_factor: 1,
        },
      }),
    onSuccess: (est) => onStarted(est),
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start.mutate();
      }}
    >
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Essence principale</span>
        <select
          value={speciesCode}
          onChange={(e) => setChosen(e.target.value)}
          className="w-full rounded-md border border-lichen-3 bg-white px-3 py-2"
        >
          {Object.entries(species.data?.species ?? {}).map(([code, sp]) => (
            <option key={code} value={code}>
              {sp.label}
              {code === suggested ? " (BD Forêt)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Âge du peuplement, si vous le connaissez</span>
        <span className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={300}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            className="tabular w-24 rounded-md border border-lichen-3 bg-white px-3 py-2"
          />
          <span className="text-mousse">ans</span>
        </span>
        <span className="mt-1 block text-mousse">
          Il précise l'estimation de la croissance annuelle.
        </span>
      </label>

      {tooLargeLimit !== null && (
        <p role="alert" className="text-sm text-ecorce">
          La zone dépasse {nf(tooLargeLimit)} ha, la limite actuelle. Dessinez une zone plus petite.
        </p>
      )}
      {start.isError && (
        <p role="alert" className="text-sm text-ecorce">
          {start.error instanceof ApiError
            ? start.error.message
            : "L'estimation n'a pas pu démarrer."}
        </p>
      )}
      <button
        type="submit"
        disabled={tooLargeLimit !== null || !speciesCode || start.isPending}
        className="w-full rounded-md bg-resine px-4 py-3 text-base font-semibold text-ombre hover:bg-resine-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {start.isPending ? "Envoi…" : "Estimer cette parcelle"}
      </button>
    </form>
  );
}
