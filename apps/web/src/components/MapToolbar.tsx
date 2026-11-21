import { useStore, type Basemap } from "../store";

const BASEMAPS: { id: Basemap; label: string }[] = [
  { id: "ortho", label: "Photo aérienne" },
  { id: "plan", label: "Plan" },
];

export function MapToolbar() {
  const basemap = useStore((s) => s.basemap);
  const setBasemap = useStore((s) => s.setBasemap);
  const drawing = useStore((s) => s.drawing);
  const startDrawing = useStore((s) => s.startDrawing);

  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Fond de carte"
        className="flex rounded-md border border-line bg-surface-raised p-0.5 shadow-md text-sm"
      >
        {BASEMAPS.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={basemap === b.id}
            onClick={() => setBasemap(b.id)}
            className={`rounded-sm px-3 py-1.5 ${
              basemap === b.id ? "bg-brand text-on-brand" : "text-ink hover:bg-surface-sunken"
            }`}
          >
            {b.label}
          </button>
        ))}
      </div>
      {!drawing && (
        <button
          type="button"
          onClick={startDrawing}
          className="rounded-md border border-line bg-surface-raised px-3 py-2 text-sm font-semibold text-ink shadow-md hover:bg-surface-sunken"
        >
          Dessiner une zone
        </button>
      )}
    </div>
  );
}

export function DrawingHelp() {
  const drawing = useStore((s) => s.drawing);
  const count = useStore((s) => s.draft.length);
  const cancel = useStore((s) => s.cancelDrawing);
  const undo = useStore((s) => s.undoPoint);
  if (!drawing) return null;
  return (
    <div
      role="status"
      className="pointer-events-auto max-w-lg rounded-md bg-brand px-4 py-3 text-sm text-on-brand shadow-md"
    >
      <p>
        Clique sur la carte pour placer les coins de la zone. Pour la fermer, clique sur le premier
        point, double-clique ou appuie sur Entrée.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <span className="tabular mr-auto text-on-brand/75">
          {count} point{count > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={undo}
          disabled={count === 0}
          className="rounded-sm px-2 py-1 hover:bg-white/10 disabled:opacity-40"
        >
          Retirer le dernier point
        </button>
        <button type="button" onClick={cancel} className="rounded-sm px-2 py-1 hover:bg-white/10">
          Annuler
        </button>
      </div>
    </div>
  );
}
