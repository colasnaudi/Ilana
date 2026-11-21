import { useQuery } from "@tanstack/react-query";
import { fetchSpeciesConfig } from "../api/client";
import type { SpeciesConfig } from "../estimation";
import { useLiveEstimate } from "../hooks/useLiveEstimate";
import { formatArea } from "../lib/geo";
import { nf } from "../lib/labels";
import { useSession } from "../session";
import { useStore } from "../store";
import { CSV_DISCLAIMER } from "./exportCsv";
import { CONFIDENCE_LABEL, categoryBars, euros, keyIndicators, rangeText } from "./format";

/** « 2023-08-22 » → « 22/08/2023 ». */
const frDate = (iso: string) => iso.split("-").reverse().join("/");

/** Résumé imprimable : invisible à l'écran, seul contenu imprimé (voir index.css). */
export function PrintSummary() {
  const r = useLiveEstimate();
  const est = useSession((s) => s.estimation);
  const params = useSession((s) => s.params);
  const selection = useStore((s) => s.selection);
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesConfig,
    staleTime: Infinity,
  });
  const cfg = species.data as unknown as SpeciesConfig | undefined;
  if (!r || !est || !params || !cfg) return null;
  const parcel = selection?.kind === "parcel" ? selection.parcel : null;
  const summary = est.summary;
  const date = new Date().toLocaleDateString("fr-FR", { dateStyle: "long" });

  return (
    <article className="print-summary text-[11pt] leading-snug text-black">
      <header className="mb-4 border-b border-black pb-2">
        <p className="text-sm">Ilana, estimation de parcelles forestières, le {date}</p>
        <h1 className="text-2xl font-semibold">
          {parcel
            ? `Parcelle ${parcel.section.replace(/^0/, "")} ${Number(parcel.numero)}, ${parcel.commune} (${parcel.code_insee})`
            : "Zone dessinée"}
        </h1>
        <p>Surface : {formatArea(est.area_ha)}</p>
      </header>

      <p className="mb-4 border-2 border-black p-2 font-semibold">{CSV_DISCLAIMER}</p>

      <h2 className="mt-3 text-lg font-semibold">Valeur indicative du bois sur pied</h2>
      <p className="text-xl font-semibold">{rangeText(r.value)}</p>
      <p>
        Valeur centrale {euros(r.value.central)} ({euros(r.value_per_ha.central)}/ha).
        {r.harvest.rate > 0 &&
          ` Récolte de ${nf(r.harvest.rate * 100)} % : ${nf(r.harvest.volume_m3)} m³, ${rangeText(r.harvest.value)}.`}
      </p>

      <h2 className="mt-3 text-lg font-semibold">{CONFIDENCE_LABEL[r.confidence.level]}</h2>
      <ul className="list-disc pl-5">
        {r.confidence.reasons.map((x) => (
          <li key={x.code}>{x.message}</li>
        ))}
        <li>Coefficients de calcul encore à calibrer sur le terrain.</li>
      </ul>

      <h2 className="mt-3 text-lg font-semibold">Indicateurs</h2>
      <table className="w-full">
        <tbody>
          {keyIndicators(r).map(([k, v, sub]) => (
            <tr key={k} className="border-b border-gray-300">
              <th className="py-0.5 text-left font-normal">{k}</th>
              <td className="text-right">{v}</td>
              <td className="pl-3 text-gray-600">{sub ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-3 text-lg font-semibold">Par catégorie de diamètre</h2>
      <table className="w-full">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="font-normal">Catégorie</th>
            <th className="text-right font-normal">Arbres</th>
            <th className="text-right font-normal">Volume</th>
            <th className="text-right font-normal">Valeur</th>
          </tr>
        </thead>
        <tbody>
          {categoryBars(r, cfg).map((c) => (
            <tr key={c.code} className="border-b border-gray-300">
              <td>
                {c.label} ({c.range})
              </td>
              <td className="text-right">{nf(c.count)}</td>
              <td className="text-right">{nf(c.volume)} m³</td>
              <td className="text-right">{rangeText({ low: c.valueLow, high: c.valueHigh })}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-3 text-lg font-semibold">Hypothèses</h2>
      <ul className="list-disc pl-5">
        <li>
          Essence : {r.species_label}
          {params.age_years ? `, ${nf(params.age_years)} ans` : ", âge non renseigné"}.
        </li>
        <li>
          Prix : {nf((params.price_factor ?? 1) * 100)} % des barèmes{" "}
          {params.price_overrides ? "(barèmes modifiés)" : "par défaut"}, {cfg.price_unit}.
        </li>
        <li>
          Données : LiDAR HD IGN
          {summary?.lidar_acquisition?.length
            ? ` acquis le ${summary.lidar_acquisition.map(frDate).join(", ")}`
            : ""}
          {summary?.point_density_m2 ? `, ${nf(summary.point_density_m2)} points/m²` : ""} ; BD
          Forêt V2 ; cadastre (Parcellaire Express). Licence Ouverte Etalab 2.0.
        </li>
        <li>
          Pipeline {summary?.pipeline_version ?? ""} ; arbres de moins de 5 m comptés comme
          régénération.
        </li>
      </ul>
    </article>
  );
}
