import { useSession } from "../session";
import { useStore, type Basemap } from "../store";
import { PencilIcon } from "./icons";

type Choice = { id: Basemap | "3d"; label: string; name: string };
const CHOICES: Choice[] = [
  { id: "ortho", label: "Photo", name: "Photo aérienne" },
  { id: "plan", label: "Plan", name: "Plan" },
  { id: "3d", label: "3D", name: "Vue 3D" },
];

/**
 * Barre unique, au même endroit sur la carte et sur la 3D : fond de carte (photo ou plan),
 * vue 3D (une fois l'estimation lancée) et dessin d'une zone.
 */
export function ViewToolbar() {
  const basemap = useStore((s) => s.basemap);
  const setBasemap = useStore((s) => s.setBasemap);
  const drawing = useStore((s) => s.drawing);
  const startDrawing = useStore((s) => s.startDrawing);
  const view = useSession((s) => s.view);
  const setView = useSession((s) => s.setView);
  const has3d = useSession((s) => s.estimation !== null && s.stream?.status !== "error");
  const current = view === "3d" ? "3d" : basemap;

  const choose = (c: Choice) => {
    if (c.id === "3d") setView("3d");
    else {
      setBasemap(c.id);
      setView("map");
    }
  };

  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Vue"
        className="flex rounded-md border border-line bg-surface-raised p-[3px] text-sm shadow-md"
      >
        {CHOICES.map((c) => {
          const disabled = c.id === "3d" && !has3d;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={current === c.id}
              aria-label={c.name}
              disabled={disabled}
              title={disabled ? "Disponible après l'estimation" : undefined}
              onClick={() => choose(c)}
              className={`rounded-[8px] px-3.5 py-1.5 ${
                current === c.id
                  ? "bg-brand font-bold text-on-brand"
                  : "font-semibold text-ink hover:bg-surface-sunken disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent"
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      {view === "map" && !drawing && (
        <button
          type="button"
          onClick={startDrawing}
          className="flex items-center gap-2 rounded-md border border-line bg-surface-raised px-3.5 py-2 text-sm font-bold text-ink shadow-md hover:bg-surface-sunken"
        >
          <PencilIcon size={18} />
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
