import { useSession, type View } from "../session";

const VIEWS: { id: View; label: string }[] = [
  { id: "map", label: "Carte" },
  { id: "3d", label: "Vue 3D" },
];

export function ViewSwitch() {
  const view = useSession((s) => s.view);
  const setView = useSession((s) => s.setView);
  return (
    <div
      role="radiogroup"
      aria-label="Vue"
      className="pointer-events-auto flex rounded-md border border-line bg-surface-raised p-0.5 shadow-md text-sm"
    >
      {VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={view === v.id}
          onClick={() => setView(v.id)}
          className={`rounded-sm px-3 py-1.5 ${view === v.id ? "bg-brand text-on-brand" : "text-ink hover:bg-surface-sunken"}`}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}
