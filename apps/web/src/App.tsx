import { lazy, Suspense, useEffect, useState } from "react";
import { Disclaimer } from "./components/Disclaimer";
import { EstimationSession } from "./components/EstimationSession";
import { DrawingHelp, ViewToolbar } from "./components/MapToolbar";
import { Notice } from "./components/Notice";
import { ParcelPanel } from "./components/ParcelPanel";
import { PortfolioButton, PortfolioPage } from "./components/Portfolio";
import { SearchBox } from "./components/SearchBox";
import { ServiceStatusList } from "./components/ServiceStatusList";
import logoUrl from "./design-system/assets/Logos/ilana-logo.svg";
import { areaHa, formatArea } from "./lib/geo";
import { parcelLabel } from "./portfolio";
import { MapView } from "./map/MapView";
import { PrintSummary } from "./results/PrintSummary";
import type { TerrainGrid } from "./scene/terrainGrid";
import { useSession } from "./session";
import { useStore } from "./store";

// Three.js et la scène ne sont chargés qu'à la première estimation.
const Scene3D = lazy(() => import("./scene/Scene3D"));

/** ?demo3d=50000[&perf] : arbres synthétiques pour mesurer la fluidité de la 3D (scene/demo.ts). */
const DEMO = (() => {
  const q = new URLSearchParams(window.location.search);
  const n = Number(q.get("demo3d"));
  return n > 0 ? { n: Math.min(n, 300_000), perf: q.has("perf") } : null;
})();
let demoStarted = false; // StrictMode exécute les effets deux fois en développement

function useDemo(): { terrain: TerrainGrid | null; perf: boolean } {
  const [terrain, setTerrain] = useState<TerrainGrid | null>(null);
  useEffect(() => {
    if (!DEMO || demoStarted) return;
    demoStarted = true;
    void import("./scene/demo").then((m) => setTerrain(m.startDemo(DEMO.n)));
  }, []);
  return { terrain, perf: DEMO?.perf ?? false };
}

/** Pastille au bas de la carte : la zone choisie et sa surface. */
function SelectionChip() {
  const selection = useStore((s) => s.selection);
  if (!selection) return null;
  const { label } = parcelLabel(selection);
  return (
    <p className="pointer-events-none flex items-center gap-2 rounded-pill bg-surface-raised px-4 py-2 text-sm font-semibold whitespace-nowrap shadow-md">
      <span aria-hidden className="h-1 w-3.5 rounded-sm bg-resin" />
      {label}, {formatArea(areaHa(selection.geometry))}
    </p>
  );
}

export default function App() {
  const hasEstimation = useSession((s) => s.estimation !== null);
  const view = useSession((s) => s.view);
  const panel = useStore((s) => s.panel);
  const demo = useDemo();
  const show3d = hasEstimation && view === "3d";
  const portfolio = panel === "portfolio";
  // Téléphone : le panneau est une feuille au-dessus de la carte, agrandie à la demande.
  const sheetOpen = useStore((s) => s.sheetOpen);
  const setSheetOpen = useStore((s) => s.setSheetOpen);

  return (
    <>
      <div className="app-shell flex h-full flex-col">
        <header className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-surface-raised px-4 py-3 sm:h-16 sm:flex-nowrap sm:py-0 lg:px-5">
          <a href="/" className="shrink-0 rounded-sm">
            <img src={logoUrl} alt="Ilana, accueil" className="h-8 w-auto sm:h-[34px]" />
          </a>
          <div className="order-last w-full sm:order-none sm:max-w-[620px] sm:flex-1">
            <SearchBox />
          </div>
          <div className="ml-auto shrink-0">
            <PortfolioButton />
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1">
          {portfolio ? (
            <div className="absolute inset-0 z-20 overflow-y-auto bg-surface lg:static lg:z-auto lg:min-w-0 lg:flex-[1.6]">
              <PortfolioPage />
            </div>
          ) : (
            <aside
              aria-label="Parcelle"
              className={`absolute inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-xl bg-surface shadow-[0_-6px_20px_rgba(14,29,21,0.2)] lg:static lg:z-auto lg:max-h-none lg:w-[440px] lg:shrink-0 lg:rounded-none lg:border-r lg:border-line lg:shadow-none ${
                sheetOpen ? "max-h-[88%]" : "max-h-[58%]"
              }`}
            >
              <button
                type="button"
                onClick={() => setSheetOpen(!sheetOpen)}
                aria-label={sheetOpen ? "Réduire le panneau" : "Agrandir le panneau"}
                aria-expanded={sheetOpen}
                className="grid h-7 shrink-0 place-items-center lg:hidden"
              >
                <span aria-hidden className="h-[5px] w-10 rounded-pill bg-line-strong" />
              </button>
              <ParcelPanel />
              <footer className="shrink-0 space-y-1.5 border-t border-line px-6 py-3">
                <Disclaimer />
                <div className="hidden lg:block">
                  <ServiceStatusList />
                </div>
              </footer>
            </aside>
          )}

          {/* @container : les barres d'outils se placent selon la largeur de la zone carte/3D. */}
          <main className="@container relative min-w-0 flex-1">
            <h1 className="sr-only">Ilana, estimation de parcelles forestières</h1>
            {/* La carte reste montée (et garde sa position) pendant que la 3D est affichée. */}
            {/* inert : ni focus clavier ni exposition aux lecteurs d'écran quand la 3D est affichée. */}
            <div className={show3d ? "invisible" : undefined} inert={show3d}>
              <MapView />
              <div className="pointer-events-none absolute inset-x-4 bottom-8 hidden justify-center lg:flex">
                <SelectionChip />
              </div>
              <div className="pointer-events-none absolute inset-x-3 bottom-24 flex flex-col items-center gap-2 lg:bottom-20">
                <DrawingHelp />
                <Notice />
              </div>
            </div>
            {hasEstimation && (
              <div className={show3d ? "absolute inset-0 z-[5] bg-night" : "hidden"}>
                <Suspense
                  fallback={
                    <p className="absolute inset-0 grid place-items-center text-on-brand/75">
                      Chargement de la vue 3D…
                    </p>
                  }
                >
                  <Scene3D perf={demo.perf} terrainOverride={demo.terrain} />
                </Suspense>
              </div>
            )}
            <div className="pointer-events-none absolute top-4 left-4 z-10">
              <ViewToolbar />
            </div>
            <EstimationSession />
          </main>
        </div>
      </div>
      <PrintSummary />
    </>
  );
}
