import type { EstimationResult } from "../estimation";
import { nf, stageLabel } from "../lib/labels";
import { treeBuffer, useSession, type ColorMode } from "../session";
import { RAMP_CSS } from "./colors";

const MODES: { id: ColorMode; label: string; unit: string; digits: number }[] = [
  { id: "height", label: "Hauteur", unit: "m", digits: 0 },
  { id: "volume", label: "Volume", unit: "m³", digits: 2 },
  { id: "value", label: "Valeur", unit: "€", digits: 0 },
];

function TreeCard({
  index,
  live,
  pinned,
}: {
  index: number;
  live: EstimationResult | null;
  pinned: boolean;
}) {
  const v = treeBuffer.view();
  if (index >= v.id.length) return null;
  const regen = v.regen[index] === 1;
  const rows: [string, string][] = [
    ["Hauteur", `${nf(v.height[index]!, 1)} m`],
    ["Houppier", `${nf(v.crown[index]!, 1)} m de large`],
  ];
  if (live && !regen && live.per_tree.dbh_cm.length > index) {
    rows.push(
      ["Diamètre estimé", `${nf(live.per_tree.dbh_cm[index]!)} cm`],
      ["Volume estimé", `${nf(live.per_tree.volume_m3[index]!, 2)} m³`],
      ["Valeur indicative", `${nf(live.per_tree.value_eur[index]!)} €`],
    );
  }
  return (
    <div className="w-60 rounded-md bg-brand px-4 py-3 text-sm text-on-brand shadow-md">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <p className="font-semibold">
          {regen ? "Jeune arbre" : "Arbre"} n° {nf(v.id[index]! + 1)}
        </p>
        {pinned && (
          <button
            type="button"
            onClick={() => useSession.getState().pin(null)}
            className="rounded-sm px-1 text-on-brand/75 hover:text-on-brand"
            aria-label="Fermer la fiche"
          >
            ✕
          </button>
        )}
      </div>
      <dl className="space-y-0.5">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-on-brand/75">{k}</dt>
            <dd className="tabular">{val}</dd>
          </div>
        ))}
      </dl>
      {regen && (
        <p className="mt-1 text-xs text-on-brand/75">Moins de 5 m : compté comme régénération.</p>
      )}
    </div>
  );
}

export function SceneOverlay({
  domain,
  live,
  onRecenter,
}: {
  domain: [number, number];
  live: EstimationResult | null;
  onRecenter: () => void;
}) {
  const colorMode = useSession((s) => s.colorMode);
  const setColorMode = useSession((s) => s.setColorMode);
  const stream = useSession((s) => s.stream);
  const hovered = useSession((s) => s.hovered);
  const pinned = useSession((s) => s.pinned);
  const pointer = useSession((s) => s.pointer);
  const mode = MODES.find((m) => m.id === colorMode)!;
  const running = stream && stream.status !== "done" && stream.status !== "error";
  const treeCount = useSession((s) => (s.treesVersion >= 0 ? treeBuffer.count : 0));

  return (
    <>
      {/* Zone étroite : sous le sélecteur Carte / Vue 3D plutôt que par-dessus. */}
      <div className="pointer-events-none absolute inset-x-3 top-16 flex flex-wrap items-start justify-end gap-2 @2xl:top-3">
        <div
          role="radiogroup"
          aria-label="Couleur des arbres"
          className="pointer-events-auto flex rounded-md border border-line bg-surface-raised p-0.5 shadow-md text-sm"
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={colorMode === m.id}
              onClick={() => setColorMode(m.id)}
              className={`rounded-sm px-3 py-1.5 ${colorMode === m.id ? "bg-brand text-on-brand" : "text-ink hover:bg-surface-sunken"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onRecenter}
          className="pointer-events-auto rounded-md border border-line bg-surface-raised px-3 py-2 text-sm font-semibold shadow-md hover:bg-surface-sunken"
        >
          Recentrer
        </button>
      </div>

      {treeCount > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-surface-raised/90 shadow-sm px-3 py-2 text-xs">
          <p className="mb-1 font-semibold">
            {mode.label} des arbres{colorMode === "value" ? " (valeur centrale)" : ""}
          </p>
          <div className="h-2 w-44 rounded-full" style={{ background: RAMP_CSS }} aria-hidden />
          <div className="tabular mt-0.5 flex justify-between text-ink-muted">
            <span>
              {nf(domain[0], mode.digits)} {mode.unit}
            </span>
            <span>
              {nf(domain[1], mode.digits)} {mode.unit}
            </span>
          </div>
        </div>
      )}

      {running && (
        <div
          role="status"
          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-brand px-4 py-2 text-sm text-on-brand"
        >
          {stageLabel(stream.stage)}
          {stream.treeCount > 0 && (
            <span className="tabular"> · {nf(stream.treeCount)} arbres</span>
          )}
        </div>
      )}

      {pinned !== null ? (
        <div className="absolute right-3 bottom-3">
          <TreeCard index={pinned} live={live} pinned />
        </div>
      ) : (
        hovered !== null &&
        pointer && (
          <div
            className="pointer-events-none fixed z-30"
            style={{ left: pointer.x + 14, top: pointer.y + 14 }}
          >
            <TreeCard index={hovered} live={live} pinned={false} />
          </div>
        )
      )}
    </>
  );
}
