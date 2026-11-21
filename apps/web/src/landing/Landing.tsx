import { useState, type FormEvent, type ReactNode } from "react";
import { CheckIcon, SearchIcon } from "../components/icons";
import logoUrl from "../design-system/assets/Logos/ilana-logo.svg";
import logoReverseUrl from "../design-system/assets/Logos/ilana-logo-reverse.svg";
import type { EstimationResult } from "../estimation";
import { formatArea } from "../lib/geo";
import { nf } from "../lib/labels";
import { totalsOf, usePortfolio } from "../portfolio";
import { CONFIDENCE_LABEL, euros, rangeText } from "../results/format";
import { CrownMap } from "./CrownMap";
import { EXAMPLE_AREA_HA, useExampleEstimate } from "./example";

const EXAMPLE = "40094 B 141";
const toApp = (q: string) => `/carte${q ? `?q=${encodeURIComponent(q)}` : ""}`;
const CANOPY = ["#2f5d3f", "#3e9a62", "#5fbf7a", "#8be38f", "#c9f27b"];
const CONF_TEXT: Record<string, string> = {
  elevee: "text-success",
  moyenne: "text-warning",
  faible: "text-danger",
};
const CONF_ICON: Record<string, string> = { elevee: "●●●", moyenne: "●●○", faible: "●○○" };

const h2 =
  "font-display text-[32px] leading-[38px] font-extrabold sm:text-[40px] sm:leading-[46px]";

function Section({
  id,
  title,
  children,
  className = "",
}: {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={`${id}-t`}
      id={id}
      className={`mx-auto max-w-[1200px] px-4 py-16 sm:px-8 sm:py-20 ${className}`}
    >
      <h2 id={`${id}-t`} className={h2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function HeroSearch() {
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    window.location.assign(toApp(q.trim()));
  };
  return (
    <form
      onSubmit={submit}
      role="search"
      className="mt-8 max-w-[540px] rounded-lg border border-line bg-surface-raised p-5 shadow-md"
    >
      <label htmlFor="hero-q" className="mb-2 block font-bold">
        Où se trouve ta parcelle ?
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            id="hero-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Commune ou 40094 B 141"
            autoComplete="off"
            className="w-full rounded-md border border-line-strong bg-surface-sunken py-3 pr-3.5 pl-11 text-base placeholder:text-ink-muted"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-brand px-5 py-3 text-base font-bold text-on-brand hover:bg-brand/90"
        >
          Estimer ma parcelle
        </button>
      </div>
      <p className="mt-3 text-[13px] text-ink-muted">
        Pas de parcelle sous la main ?{" "}
        <a href={toApp(EXAMPLE)} className="font-bold text-accent underline underline-offset-2">
          Essaie avec {EXAMPLE}
        </a>
        , un pin maritime des Landes.
      </p>
    </form>
  );
}

/** Carte flottante sur l'illustration : le résultat réel de l'exemple. */
function ExampleCard({ r }: { r: EstimationResult | null }) {
  if (!r) return null;
  return (
    <div className="pointer-events-none absolute top-3 left-3 max-w-[240px] rounded-lg bg-surface-raised px-4 py-3.5 shadow-md sm:top-5 sm:left-5">
      <p className="text-xs font-bold text-ink-muted">Parcelle B 141, Escource</p>
      <p className="tabular mt-1 text-[22px] leading-7 font-bold">{rangeText(r.value)}</p>
      <p className="mt-0.5 text-[13px] text-ink-muted">
        {nf(r.tree_count)} arbres, {formatArea(EXAMPLE_AREA_HA)}, pin maritime
      </p>
      <p
        className={`mt-2 flex items-center gap-1.5 text-[13px] font-semibold ${CONF_TEXT[r.confidence.level]}`}
      >
        <span aria-hidden className="tracking-tight">
          {CONF_ICON[r.confidence.level]}
        </span>
        {CONFIDENCE_LABEL[r.confidence.level]}
      </p>
    </div>
  );
}

/** Exemple chiffré : la carte de résultat de la parcelle B 141, calculée par le vrai modèle. */
function ExampleResult({ r }: { r: EstimationResult }) {
  const counts = r.height_histogram.counts;
  const first = Math.max(
    0,
    counts.findIndex((c) => c > 0),
  );
  const shown = counts.slice(first);
  const max = Math.max(1, ...shown);
  const bin = r.height_histogram.bin_m;
  const tiles: [string, string, string][] = [
    ["Arbres", nf(r.tree_count), `${nf(r.stems_per_ha)} tiges/ha`],
    [
      "Hauteur H0",
      r.h0_m === null ? "non calculée" : `${nf(r.h0_m, 1)} m`,
      r.height_mean_m === null ? "" : `moyenne ${nf(r.height_mean_m, 1)} m`,
    ],
    ["Volume", `${nf(r.volume_m3)} m³`, `${nf(r.increment_m3_ha_yr, 1)} m³/ha/an`],
  ];
  return (
    <div className="rounded-[24px] border border-line bg-surface-raised p-6 shadow-md sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[17px] font-bold">Parcelle B 141, Escource</p>
        <p className="text-[13px] text-ink-muted">Exemple réel, recalculé en direct</p>
      </div>
      <p className="mt-4 text-[13px] text-ink-muted">Valeur indicative du bois sur pied</p>
      <p className="kpi tabular">{rangeText(r.value)}</p>
      <p className="mt-1 text-sm">
        Valeur centrale {euros(r.value.central)}, soit {euros(r.value_per_ha.central)} par hectare
      </p>
      <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line">
        {tiles.map(([k, v, sub]) => (
          <div key={k} className="bg-surface-raised p-3.5">
            <dt className="text-xs font-bold text-ink-muted">{k}</dt>
            <dd className="tabular mt-0.5 text-lg font-bold sm:text-xl">{v}</dd>
            <dd className="text-xs text-ink-muted">{sub}</dd>
          </div>
        ))}
      </dl>
      <figure className="mt-5">
        <figcaption className="mb-2 text-[13px] font-bold">Arbres par classe de hauteur</figcaption>
        <div aria-hidden className="flex h-[90px] items-end gap-1">
          {shown.map((c, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-[4px]"
              style={{
                height: `${Math.max(2, (c / max) * 100)}%`,
                background: CANOPY[Math.min(4, Math.floor((i / shown.length) * 5))],
              }}
            />
          ))}
        </div>
        <div className="tabular mt-1 flex justify-between text-xs text-ink-muted">
          <span>{nf(first * bin)} m</span>
          <span>{nf((first + shown.length) * bin)} m</span>
        </div>
        <p className="sr-only">
          {shown
            .map(
              (c, i) =>
                `${nf((first + i) * bin)} à ${nf((first + i + 1) * bin)} m : ${nf(c)} arbres`,
            )
            .join(" ; ")}
        </p>
      </figure>
    </div>
  );
}

const STEPS: [string, string][] = [
  [
    "Choisis la parcelle",
    "Tape sa référence cadastrale ou sa commune, clique dessus sur la carte, ou dessine le contour d'un bois qui ne suit pas le cadastre.",
  ],
  [
    "Ilana repère chaque arbre",
    "Le relevé LiDAR décrit le sol et les cimes à quelques centimètres près. Ilana en tire la hauteur de la végétation, puis isole chaque cime et son houppier, la couronne de branches vue du ciel.",
  ],
  [
    "Lis la fourchette",
    "Arbres, hauteurs, volume, croissance et valeur s'affichent au fil du calcul, avec la parcelle en 3D. Change l'essence ou les prix : tout se recalcule aussitôt.",
  ],
];

const OUTPUTS: [string, string][] = [
  ["Arbres et densité", "Les arbres de plus de 5 m, les tiges par hectare, la régénération."],
  [
    "Hauteurs",
    "Chaque arbre, la moyenne et la hauteur dominante H0, celle des 100 plus gros arbres à l'hectare.",
  ],
  ["Volume et croissance", "Le bois sur pied en m³ et l'accroissement par hectare et par an."],
  ["Valeur", "Une fourchette par catégorie de bois, avec des prix que tu peux ajuster."],
];

const LIMITS: [string, string][] = [
  [
    "Une fourchette, jamais un chiffre sec",
    "Chaque valeur vient avec sa borne basse et sa borne haute. La valeur centrale n'est qu'un repère.",
  ],
  [
    "Un indice de confiance",
    "Élevée, moyenne ou faible, avec ses raisons : feuillus aux cimes moins nettes, peuplement très dense ou étagé, âge inconnu.",
  ],
  [
    "Des coefficients encore à calibrer",
    "Diamètres, volumes et prix reposent sur des valeurs de départ. Avant de vendre une coupe, fais appel à un expert forestier ou à ton gestionnaire.",
  ],
];

const FAQ: [string, string][] = [
  [
    "Ma région est-elle couverte ?",
    "Le LiDAR HD de l'IGN couvre la France progressivement. Si ta parcelle n'est pas encore relevée, Ilana te le dit dès le début du calcul.",
  ],
  [
    "Quelle précision attendre ?",
    "Le comptage est fiable sur les résineux adultes. Il sous-estime les jeunes peuplements très serrés et les feuillus. L'indice de confiance le signale parcelle par parcelle.",
  ],
  [
    "D'où viennent les données ?",
    "De l'IGN : LiDAR HD pour le relief et la végétation, BD Forêt pour le type de peuplement, Parcellaire Express pour le cadastre. Licence Ouverte Etalab 2.0.",
  ],
  [
    "Mes parcelles sont-elles envoyées quelque part ?",
    "La liste « Mes parcelles » reste dans ton navigateur. Seul le contour de la parcelle est envoyé au serveur pour le calcul.",
  ],
];

export default function Landing() {
  const items = usePortfolio((s) => s.items);
  const saved = items.length;
  const t = totalsOf(items);
  const r = useExampleEstimate();

  return (
    <div className="min-h-full bg-surface text-ink">
      <header className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-3 px-4 py-4 sm:px-8">
        <a href="/" className="rounded-sm">
          <img src={logoUrl} alt="Ilana, accueil" className="h-10 w-auto" />
        </a>
        <nav
          aria-label="Principale"
          className="ml-auto flex flex-wrap items-center gap-1 text-[15px] font-semibold"
        >
          <a
            href="#fonctionnement"
            className="hidden rounded-md px-3.5 py-2.5 hover:bg-surface-sunken md:block"
          >
            Comment ça marche
          </a>
          <a
            href="#questions"
            className="hidden rounded-md px-3.5 py-2.5 hover:bg-surface-sunken md:block"
          >
            Questions
          </a>
          {saved > 0 && (
            <a
              href="/carte?vue=mes-parcelles"
              className="flex items-center gap-2 rounded-md px-3.5 py-2.5 hover:bg-surface-sunken"
            >
              Mes parcelles ({nf(saved)})
            </a>
          )}
          <a
            href="/carte"
            className="rounded-md bg-brand px-4 py-2.5 font-bold text-on-brand hover:bg-brand/90"
          >
            Ouvrir la carte
          </a>
        </nav>
      </header>

      <main>
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pt-8 pb-16 sm:px-8 lg:grid-cols-2 lg:gap-14 lg:pt-10 lg:pb-[72px]">
          <div>
            <h1 className="font-display text-[44px] leading-[48px] font-extrabold tracking-[-0.5px] sm:text-[60px] sm:leading-[64px]">
              Ta forêt,
              <br />
              arbre par arbre.
            </h1>
            <p className="mt-5 max-w-[520px] text-[18px] leading-7">
              Ilana repère chaque arbre de ta parcelle dans le relevé LiDAR de l'IGN, mesure sa
              hauteur et estime le volume et la valeur du bois sur pied. Une fourchette prudente,
              sans te déplacer.
            </p>
            <HeroSearch />
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-sm text-ink-muted">
              {[
                "Relevés LiDAR HD de l'IGN",
                "Sans compte à créer",
                "Résultat en une à deux minutes",
              ].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <CheckIcon size={18} className="text-accent" />
                  {x}
                </li>
              ))}
            </ul>
          </div>
          <CrownMap overlay={<ExampleCard r={r} />} />
        </div>

        <div className="border-y border-line bg-surface-sunken">
          <Section id="fonctionnement" title="Comment ça marche">
            <ol className="mt-10 grid gap-10 md:grid-cols-3">
              {STEPS.map(([title, text], i) => (
                <li key={title}>
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="grid size-11 place-items-center rounded-pill bg-brand font-display text-xl font-extrabold text-on-brand"
                    >
                      {i + 1}
                    </span>
                    {i < STEPS.length - 1 && (
                      <span aria-hidden className="hidden h-0.5 flex-1 bg-line md:block" />
                    )}
                  </div>
                  <h3 className="mt-4 text-[17px] leading-6 font-bold">{title}</h3>
                  <p className="mt-2 text-ink-muted">{text}</p>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <section
          aria-labelledby="resultats-t"
          className="mx-auto grid max-w-[1200px] items-center gap-14 px-4 py-16 sm:px-8 sm:py-[88px] lg:grid-cols-2"
        >
          <div>
            <h2 id="resultats-t" className={h2}>
              Ce que tu sauras de ta parcelle
            </h2>
            <p className="mt-4 max-w-[480px] text-[17px] leading-[26px]">
              Les chiffres qu'un gestionnaire regarde en premier, chacun avec son unité et sa marge.
            </p>
            <dl className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2">
              {OUTPUTS.map(([k, v]) => (
                <div key={k}>
                  <dt className="font-bold">{k}</dt>
                  <dd className="mt-1 text-ink-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {r ? (
            <ExampleResult r={r} />
          ) : (
            <img
              src="/landing/apercu-3d.webp"
              width={1440}
              height={900}
              loading="lazy"
              alt="L'application Ilana : à gauche la valeur estimée et les indicateurs, à droite la vue 3D des arbres colorés par hauteur."
              className="h-auto w-full rounded-lg border border-line shadow-md"
            />
          )}
        </section>

        <div className="bg-brand text-on-brand">
          <section
            aria-labelledby="mes-parcelles-t"
            id="mes-parcelles"
            className="mx-auto grid max-w-[1200px] items-center gap-14 px-4 py-16 sm:px-8 sm:py-[88px] lg:grid-cols-2"
          >
            <div>
              <h2 id="mes-parcelles-t" className={h2}>
                Toutes tes parcelles, un seul total
              </h2>
              <p className="mt-5 max-w-[480px] text-[17px] leading-[26px]">
                Une propriété tient rarement en une parcelle. Estime chacune, ajoute-la à « Mes
                parcelles » : Ilana additionne surfaces, arbres, volumes, croissance et fourchettes
                de valeur.
              </p>
              <p className="mt-3.5 max-w-[480px] text-accent-soft">
                Pas de compte : la liste reste dans ton navigateur. Rouvre une parcelle, retire-la,
                ou exporte le total en tableur.
              </p>
              <a
                href={saved > 0 ? "/carte?vue=mes-parcelles" : "/carte"}
                className="mt-7 inline-block rounded-md bg-on-brand px-5 py-3 font-bold text-brand hover:bg-on-brand/90"
              >
                {saved > 0
                  ? `Voir mes ${nf(saved)} parcelle${saved > 1 ? "s" : ""}`
                  : "Estimer ma première parcelle"}
              </a>
            </div>
            {saved > 0 ? (
              <div className="rounded-[24px] bg-surface p-6 text-ink shadow-md sm:p-7">
                <p className="text-[13px] text-ink-muted">
                  {saved > 1
                    ? `Valeur indicative de tes ${nf(saved)} parcelles`
                    : "Valeur indicative de ta parcelle"}
                </p>
                <p className="kpi tabular">{rangeText(t.value)}</p>
                <p className="tabular mt-1 text-sm">
                  {formatArea(t.area_ha)}, {nf(t.tree_count)} arbres, {nf(t.volume_m3)} m³ sur pied,{" "}
                  {nf(t.increment_m3_yr)} m³ par an
                </p>
                <ul className="mt-5 divide-y divide-line border-y border-line">
                  {items.slice(0, 4).map((p) => (
                    <li key={p.key} className="flex justify-between gap-3 py-3">
                      <span>
                        <span className="font-bold">{p.label}</span>
                        <span className="block text-[13px] text-ink-muted">
                          {formatArea(p.snapshot.area_ha)}, {p.snapshot.species_label.toLowerCase()}
                        </span>
                      </span>
                      <span className="tabular font-bold">{rangeText(p.snapshot.value)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <img
                src="/landing/mes-parcelles.webp"
                width={1774}
                height={1468}
                loading="lazy"
                alt="Le panneau Mes parcelles avec deux parcelles d'Escource : la valeur totale, la surface, le nombre d'arbres, le volume et l'accroissement additionnés, puis la liste des parcelles."
                className="h-auto w-full rounded-xl shadow-md"
              />
            )}
          </section>
        </div>

        <Section id="limites" title="Une estimation, pas une expertise" className="pb-10 sm:pb-10">
          <div className="mt-9 grid gap-10 md:grid-cols-3">
            {LIMITS.map(([k, v]) => (
              <div key={k}>
                <h3 className="text-[17px] leading-6 font-bold">{k}</h3>
                <p className="mt-2 text-ink-muted">{v}</p>
              </div>
            ))}
          </div>
        </Section>

        <section
          id="questions"
          aria-labelledby="questions-t"
          className="mx-auto grid max-w-[1200px] gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pb-[88px] lg:grid-cols-[1fr_1.4fr]"
        >
          <h2 id="questions-t" className={h2}>
            Questions fréquentes
          </h2>
          <div className="border-t border-line">
            {FAQ.map(([q, a], i) => (
              <details key={q} open={i === 0} className="group border-b border-line py-4">
                <summary className="flex cursor-pointer list-none justify-between gap-4 text-[17px] font-bold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span
                    aria-hidden
                    className="text-2xl leading-6 text-accent transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-2.5 text-ink-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="cta-t"
          className="mx-auto mb-16 max-w-[1200px] px-4 sm:mb-[88px] sm:px-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-[24px] bg-accent-soft p-8 sm:p-12">
            <div>
              <h2 id="cta-t" className="font-display text-[28px] leading-[34px] font-extrabold">
                Combien d'arbres sur ta parcelle ?
              </h2>
              <p className="mt-2">Une référence cadastrale suffit pour commencer.</p>
            </div>
            <a
              href="/carte"
              className="rounded-md bg-brand px-5 py-3.5 text-base font-bold text-on-brand hover:bg-brand/90"
            >
              Estimer ma parcelle
            </a>
          </div>
        </section>
      </main>

      <footer className="bg-night text-on-brand">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 sm:px-8 md:flex-row md:items-start md:justify-between md:gap-12">
          <img src={logoReverseUrl} alt="Ilana" className="h-9 w-auto self-start" />
          <p className="max-w-xl text-[13px] leading-5 text-[#B8C7B5]">
            <strong className="font-bold text-on-brand">Estimation indicative.</strong> Calculée
            automatiquement à partir des relevés LiDAR de l'IGN, de la BD Forêt et de coefficients
            encore à calibrer. Elle ne remplace pas l'avis d'un expert forestier.
          </p>
          <p className="text-[13px] leading-5 text-[#B8C7B5]">
            Données IGN, Licence Ouverte Etalab 2.0
          </p>
        </div>
      </footer>
    </div>
  );
}
