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
        className="flex rounded-md border border-lichen-3 bg-lichen p-0.5 text-sm"
      >
        {BASEMAPS.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={basemap === b.id}
            onClick={() => setBasemap(b.id)}
            className={`rounded px-3 py-1.5 ${
              basemap === b.id ? "bg-ombre text-lichen" : "text-ombre hover:bg-lichen-2"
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
          className="rounded-md border border-lichen-3 bg-lichen px-3 py-2 text-sm text-ombre hover:bg-lichen-2"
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
      className="pointer-events-auto max-w-lg rounded-md bg-ombre px-4 py-3 text-sm text-lichen shadow-lg"
    >
      <p>
        Cliquez sur la carte pour placer les coins de la zone. Pour la fermer, cliquez sur le
        premier point, double-cliquez ou appuyez sur Entrée.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <span className="tabular mr-auto text-lichen-3">
          {count} point{count > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={undo}
          disabled={count === 0}
          className="rounded px-2 py-1 hover:bg-ombre-2 disabled:opacity-40"
        >
          Retirer le dernier point
        </button>
        <button type="button" onClick={cancel} className="rounded px-2 py-1 hover:bg-ombre-2">
          Annuler
        </button>
      </div>
    </div>
  );
}
