import { lazy, Suspense, useEffect, useState } from "react";
import { Disclaimer } from "./components/Disclaimer";
import { EstimationSession } from "./components/EstimationSession";
import { DrawingHelp, MapToolbar } from "./components/MapToolbar";
import { Notice } from "./components/Notice";
import { ParcelPanel } from "./components/ParcelPanel";
import { SearchBox } from "./components/SearchBox";
import { ServiceStatusList } from "./components/ServiceStatusList";
import { ViewSwitch } from "./components/ViewSwitch";
import { MapView } from "./map/MapView";
import { PrintSummary } from "./results/PrintSummary";
import type { TerrainGrid } from "./scene/terrainGrid";
import { useSession } from "./session";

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

export default function App() {
  const hasEstimation = useSession((s) => s.estimation !== null);
  const view = useSession((s) => s.view);
  const demo = useDemo();
  const show3d = hasEstimation && view === "3d";

  return (
    <>
      <div className="app-shell flex h-full flex-col-reverse lg:flex-row">
        <aside
          aria-label="Parcelle"
          className={`relative z-10 flex max-h-[55vh] min-h-0 flex-col border-t border-lichen-3 bg-lichen lg:max-h-none lg:shrink-0 lg:border-t-0 lg:border-r ${hasEstimation ? "lg:w-[420px]" : "lg:w-[380px]"}`}
        >
          <header className="flex items-center gap-2.5 px-5 pt-4 pb-3">
            <img src="/favicon.svg" alt="" className="size-7" />
            <span className="text-xl font-semibold tracking-tight">Sylva</span>
            <span className="ml-auto text-sm text-mousse">Estimer une forêt</span>
          </header>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-5">
            <SearchBox />
            <ParcelPanel />
          </div>
          <footer className="space-y-2 border-t border-lichen-3 px-5 py-3">
            <Disclaimer />
            <ServiceStatusList />
          </footer>
        </aside>

        {/* @container : les barres d'outils se placent selon la largeur de la zone carte/3D. */}
        <main className="@container relative min-h-0 flex-1">
          <h1 className="sr-only">Sylva, estimation de parcelles forestières</h1>
          {/* La carte reste montée (et garde sa position) pendant que la 3D est affichée. */}
          {/* inert : ni focus clavier ni exposition aux lecteurs d'écran quand la 3D est affichée. */}
          <div className={show3d ? "invisible" : undefined} inert={show3d}>
            <MapView />
            <div
              className={`pointer-events-none absolute inset-x-3 flex flex-col items-end gap-2 ${hasEstimation ? "top-16 @2xl:top-3" : "top-3"}`}
            >
              <MapToolbar />
            </div>
            <div className="pointer-events-none absolute inset-x-3 bottom-10 flex flex-col items-center gap-2">
              <DrawingHelp />
              <Notice />
            </div>
          </div>
          {hasEstimation && (
            <div className={show3d ? "absolute inset-0 z-[5] bg-lichen" : "hidden"}>
              <Suspense
                fallback={
                  <p className="absolute inset-0 grid place-items-center text-mousse">
                    Chargement de la vue 3D…
                  </p>
                }
              >
                <Scene3D perf={demo.perf} terrainOverride={demo.terrain} />
              </Suspense>
            </div>
          )}
          {hasEstimation && (
            <div className="pointer-events-none absolute top-3 left-3 z-10">
              <ViewSwitch />
            </div>
          )}
          <EstimationSession />
        </main>
      </div>
      <PrintSummary />
    </>
  );
}
