import { Disclaimer } from "./components/Disclaimer";
import { ServiceStatusList } from "./components/ServiceStatusList";

export default function App() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="bg-pin-900 text-pin-50">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4 sm:px-6">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="font-serif text-2xl tracking-wide">Sylva</span>
          <span className="ml-auto hidden text-sm text-pin-200 sm:block">
            Estimation de parcelles forestières
          </span>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_20rem]">
        <section className="space-y-5">
          <h1 className="font-serif text-4xl leading-tight text-pin-900 sm:text-5xl">
            Que vaut votre forêt sur pied&nbsp;?
          </h1>
          <p className="max-w-prose text-lg text-pin-950/80">
            Sélectionnez une parcelle cadastrale : Sylva compte les arbres à partir du LiDAR HD de
            l'IGN, mesure leur hauteur, estime le volume de bois, l'accroissement annuel et une
            fourchette de valeur, puis vous montre la parcelle en 3D.
          </p>
          <p className="text-sm text-pin-700">
            Zone pilote : massif landais, pin maritime. La carte et la scène 3D arrivent dans les
            prochaines étapes.
          </p>
          <Disclaimer />
        </section>

        <aside className="h-fit rounded-xl border border-pin-900/10 bg-white/70 p-5 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-pin-700 uppercase">
            État des services
          </h2>
          <ServiceStatusList />
        </aside>
      </main>

      <footer className="border-t border-pin-900/10 py-4 text-center text-xs text-pin-700">
        Données : IGN (LiDAR HD, BD Forêt, cadastre) — Licence Ouverte Etalab
      </footer>
    </div>
  );
}
