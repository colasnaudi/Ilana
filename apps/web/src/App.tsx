import { Disclaimer } from "./components/Disclaimer";
import { DrawingHelp, MapToolbar } from "./components/MapToolbar";
import { Notice } from "./components/Notice";
import { ParcelPanel } from "./components/ParcelPanel";
import { SearchBox } from "./components/SearchBox";
import { ServiceStatusList } from "./components/ServiceStatusList";
import { MapView } from "./map/MapView";

export default function App() {
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <aside
        aria-label="Parcelle"
        className="relative z-10 flex max-h-[55vh] min-h-0 flex-col border-t border-lichen-3 bg-lichen md:max-h-none md:w-[380px] md:shrink-0 md:border-t-0 md:border-r"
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

      <main className="relative min-h-0 flex-1">
        <h1 className="sr-only">Sylva, estimation de parcelles forestières</h1>
        <MapView />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-end gap-2 md:items-end">
          <MapToolbar />
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-10 flex flex-col items-center gap-2">
          <DrawingHelp />
          <Notice />
        </div>
      </main>
    </div>
  );
}
