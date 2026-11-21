import { useState, type FormEvent, type ReactNode } from "react";
import logoUrl from "../design-system/assets/Logos/ilana-logo.svg";
import logoReverseUrl from "../design-system/assets/Logos/ilana-logo-reverse.svg";
import { nf } from "../lib/labels";
import { usePortfolio } from "../portfolio";
import { CrownMap } from "./CrownMap";

const EXAMPLE = "40094 B 141";
const toApp = (q: string) => `/carte${q ? `?q=${encodeURIComponent(q)}` : ""}`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-20">
      <h2
        id={id}
        className="font-display text-[28px] leading-[34px] font-extrabold sm:text-[40px] sm:leading-[46px]"
      >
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
    <form onSubmit={submit} role="search" className="mt-8 max-w-xl">
      <label htmlFor="hero-q" className="mb-1.5 block text-sm font-bold">
        Où se trouve ta parcelle ?
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="hero-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Commune ou référence cadastrale"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-md border border-line-strong bg-surface-raised px-4 py-3 text-base placeholder:text-ink-muted"
        />
        <button
          type="submit"
          className="rounded-md bg-brand px-5 py-3 text-base font-bold text-on-brand hover:bg-brand/90"
        >
          Estimer ma parcelle
        </button>
      </div>
      <p className="mt-2 text-sm text-ink-muted">
        Pas de parcelle sous la main ?{" "}
        <a href={toApp(EXAMPLE)} className="font-semibold text-accent underline underline-offset-2">
          Essaie avec {EXAMPLE}
        </a>
        , un pin maritime des Landes.
      </p>
    </form>
  );
}

const STEPS: [string, string][] = [
  [
    "Choisis la parcelle",
    "Tape sa référence cadastrale ou sa commune, clique dessus sur la carte, ou dessine le contour d'un bois qui ne suit pas le cadastre.",
  ],
  [
    "Ilana repère chaque arbre",
    "Le relevé LiDAR HD de l'IGN décrit le sol et les cimes à quelques centimètres près. Ilana en tire la hauteur de la végétation, puis isole chaque cime et son houppier.",
  ],
  [
    "Lis la fourchette",
    "Nombre d'arbres, hauteurs, volume, croissance et valeur du bois sur pied s'affichent au fil du calcul, avec la vue 3D de la parcelle. Change l'essence ou les prix : tout se recalcule aussitôt.",
  ],
];

const OUTPUTS: [string, string][] = [
  [
    "Arbres et densité",
    "Le nombre d'arbres de plus de 5 m, les tiges par hectare et la régénération.",
  ],
  [
    "Hauteurs",
    "La hauteur de chaque arbre, la moyenne et la hauteur dominante H0 : celle des 100 plus gros arbres à l'hectare, le repère des forestiers.",
  ],
  [
    "Volume et croissance",
    "Le volume de bois sur pied et l'accroissement en m³ par hectare et par an.",
  ],
  [
    "Valeur",
    "Une fourchette basse, centrale et haute, par catégorie de bois, avec des barèmes de prix que tu peux ajuster.",
  ],
  ["Vue 3D", "Le relief réel et chaque arbre à sa place, colorés par hauteur, volume ou valeur."],
  ["Exports", "Le tableau des arbres en CSV et un résumé imprimable, avertissement compris."],
];

export default function Landing() {
  const saved = usePortfolio((s) => s.items.length);

  return (
    <div className="min-h-full bg-surface text-ink">
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-8">
        <a href="/" className="rounded-sm">
          <img src={logoUrl} alt="Ilana, accueil" className="h-10 w-auto" />
        </a>
        <nav
          aria-label="Principale"
          className="ml-auto flex items-center gap-1 text-sm font-semibold sm:gap-2"
        >
          <a
            href="#fonctionnement"
            className="hidden rounded-md px-3 py-2 hover:bg-surface-sunken sm:block"
          >
            Comment ça marche
          </a>
          {saved > 0 && (
            <a
              href="/carte?vue=mes-parcelles"
              className="rounded-md px-3 py-2 hover:bg-surface-sunken"
            >
              Mes parcelles ({nf(saved)})
            </a>
          )}
          <a
            href="/carte"
            className="rounded-md bg-brand px-4 py-2 text-on-brand hover:bg-brand/90"
          >
            Ouvrir la carte
          </a>
        </nav>
      </header>

      <main>
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-8 pb-16 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-14">
          <div>
            <h1 className="font-display text-[40px] leading-[46px] font-extrabold sm:text-[56px] sm:leading-[60px]">
              Ta forêt,
              <br />
              arbre par arbre.
            </h1>
            <p className="mt-5 max-w-xl text-[17px] leading-[26px]">
              Ilana repère chaque arbre de ta parcelle dans le relevé LiDAR de l'IGN, mesure sa
              hauteur et estime le volume et la valeur du bois sur pied. Une fourchette prudente, en
              une à deux minutes, sans te déplacer.
            </p>
            <HeroSearch />
          </div>
          <CrownMap />
        </div>

        <div className="border-y border-line bg-surface-sunken">
          <Section id="fonctionnement" title="Comment ça marche">
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-4 md:block">
                  <span
                    aria-hidden
                    className="font-display text-[40px] leading-none font-extrabold text-accent md:mb-4 md:block"
                  >
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-[17px] leading-6 font-bold">{title}</h3>
                    <p className="mt-2 text-ink-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <Section id="resultats" title="Ce que tu obtiens">
          <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1.3fr_1fr]">
            <img
              src="/landing/apercu-3d.webp"
              width={1366}
              height={860}
              loading="lazy"
              alt="L'application Ilana sur la parcelle B 141 : à gauche la valeur estimée, de 11 500 à 19 200 euros, et les indicateurs ; à droite la vue 3D des arbres colorés par hauteur, avec la fiche d'un arbre de 14,4 mètres."
              className="h-auto w-full rounded-lg border border-line shadow-md"
            />
            <dl className="divide-y divide-line border-y border-line">
              {OUTPUTS.map(([k, v]) => (
                <div key={k} className="py-3">
                  <dt className="font-bold">{k}</dt>
                  <dd className="mt-0.5 text-ink-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>

        <div className="bg-brand text-on-brand">
          <Section id="mes-parcelles" title="Toutes tes parcelles, un seul total">
            <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1fr_1fr]">
              <div className="max-w-xl space-y-4 text-[17px] leading-[26px]">
                <p>
                  Une propriété forestière tient rarement en une parcelle. Estime chacune, puis
                  ajoute-la à « Mes parcelles » : Ilana additionne les surfaces, les arbres, les
                  volumes, la croissance et les fourchettes de valeur.
                </p>
                <p className="text-on-brand/80">
                  Pas de compte à créer : la liste reste dans ton navigateur. Tu peux rouvrir chaque
                  parcelle, la retirer, ou exporter le total en CSV.
                </p>
                <a
                  href={saved > 0 ? "/carte?vue=mes-parcelles" : "/carte"}
                  className="inline-block rounded-md bg-on-brand px-5 py-3 font-bold text-brand hover:bg-on-brand/90"
                >
                  {saved > 0
                    ? `Voir mes ${nf(saved)} parcelle${saved > 1 ? "s" : ""}`
                    : "Estimer ma première parcelle"}
                </a>
              </div>
              <img
                src="/landing/mes-parcelles.webp"
                width={840}
                height={1300}
                loading="lazy"
                alt="Le panneau Mes parcelles avec deux parcelles d'Escource : la valeur totale, la surface, le nombre d'arbres, le volume et l'accroissement additionnés, puis la liste des parcelles."
                className="mx-auto h-auto w-full max-w-md rounded-lg shadow-md"
              />
            </div>
          </Section>
        </div>

        <Section id="limites" title="Une estimation, pas une expertise">
          <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            <div>
              <h3 className="text-[17px] leading-6 font-bold">
                Une fourchette, jamais un chiffre sec
              </h3>
              <p className="mt-2 text-ink-muted">
                Chaque valeur vient avec sa borne basse et sa borne haute. La valeur centrale n'est
                qu'un repère.
              </p>
            </div>
            <div>
              <h3 className="text-[17px] leading-6 font-bold">Un indice de confiance</h3>
              <p className="mt-2 text-ink-muted">
                Élevée, moyenne ou faible, avec ses raisons : feuillus aux cimes moins nettes,
                peuplement très dense ou étagé, âge inconnu.
              </p>
            </div>
            <div>
              <h3 className="text-[17px] leading-6 font-bold">
                Des coefficients encore à calibrer
              </h3>
              <p className="mt-2 text-ink-muted">
                Diamètres, volumes et prix reposent sur des valeurs de départ. Avant de vendre une
                coupe, fais appel à un expert forestier ou à ton gestionnaire.
              </p>
            </div>
          </div>
          <p className="mt-10 max-w-3xl text-sm text-ink-muted">
            Données publiques de l'IGN : LiDAR HD (relief et végétation), BD Forêt V2 (type de
            peuplement), Parcellaire Express (cadastre), sous Licence Ouverte Etalab 2.0. Le LiDAR
            HD couvre la France progressivement : certaines zones ne sont pas encore disponibles.
          </p>
        </Section>
      </main>

      <footer className="bg-night text-on-brand">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-8 md:flex-row md:items-start md:justify-between">
          <img src={logoReverseUrl} alt="Ilana" className="h-9 w-auto self-start" />
          <p className="max-w-xl text-sm text-on-brand/80">
            <strong className="font-semibold text-on-brand">Estimation indicative.</strong> Calculée
            automatiquement à partir des relevés LiDAR de l'IGN, de la BD Forêt et de coefficients
            encore à calibrer. Elle ne remplace pas l'avis d'un expert forestier.
          </p>
          <a
            href="/carte"
            className="self-start rounded-md bg-on-brand px-4 py-2 text-sm font-bold text-night hover:bg-on-brand/90"
          >
            Ouvrir la carte
          </a>
        </div>
      </footer>
    </div>
  );
}
