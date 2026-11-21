import type { EstimationResult } from "../estimation";
import { nf, stageLabel } from "../lib/labels";
import { treeBuffer, useSession, type ColorMode } from "../session";
import { CloseIcon, RecenterIcon } from "../components/icons";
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
    <div className="w-64 rounded-lg bg-surface-raised px-4 py-3.5 text-sm text-ink shadow-[0_6px_20px_rgba(14,29,21,0.25)]">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="font-bold">
          {regen ? "Jeune arbre" : "Arbre"} n° {nf(v.id[index]! + 1)}
        </p>
        {pinned && (
          <button
            type="button"
            onClick={() => useSession.getState().pin(null)}
            className="-mr-2 grid size-8 place-items-center rounded-sm text-ink-muted hover:bg-surface-sunken hover:text-ink"
            aria-label="Fermer la fiche"
          >
            <CloseIcon size={18} />
          </button>
        )}
      </div>
      <dl className="space-y-0.5">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="tabular font-semibold">{val}</dd>
          </div>
        ))}
      </dl>
      {regen && (
        <p className="mt-1 text-xs text-ink-muted">Moins de 5 m : compté comme régénération.</p>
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
      {/* Zone étroite : sous la barre de vue plutôt que par-dessus. */}
      <div className="pointer-events-none absolute inset-x-4 top-16 flex flex-wrap items-start justify-end gap-2 @2xl:top-4">
        <div
          role="radiogroup"
          aria-label="Couleur des arbres"
          className="pointer-events-auto flex items-center gap-1 rounded-md border border-line bg-surface-raised p-[3px] pl-3 text-sm shadow-md"
        >
          <span aria-hidden className="mr-1 text-[13px] text-ink-muted">
            Couleur
          </span>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={colorMode === m.id}
              onClick={() => setColorMode(m.id)}
              className={`rounded-[8px] px-3 py-1.5 ${colorMode === m.id ? "bg-brand font-bold text-on-brand" : "font-semibold text-ink hover:bg-surface-sunken"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onRecenter}
          aria-label="Recentrer la vue"
          title="Recentrer la vue"
          className="pointer-events-auto grid size-11 place-items-center rounded-md border border-line bg-surface-raised shadow-md hover:bg-surface-sunken"
        >
          <RecenterIcon />
        </button>
      </div>

      {treeCount > 0 && (
        <div className="pointer-events-none absolute bottom-4 left-4 rounded-md bg-surface-raised px-3.5 py-2.5 text-xs shadow-md">
          <p className="mb-1.5 font-bold">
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

      {running ? (
        <div
          role="status"
          className="pointer-events-none absolute bottom-7 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-pill bg-surface-raised px-4 py-2.5 text-sm font-semibold whitespace-nowrap shadow-md"
        >
          <span
            aria-hidden
            className="size-4 animate-spin rounded-pill border-[3px] border-brand border-r-line"
          />
          {stageLabel(stream.stage)}
          {stream.treeCount > 0 && <span className="tabular">, {nf(stream.treeCount)} arbres</span>}
        </div>
      ) : (
        pinned === null &&
        treeCount > 0 && (
          <p className="pointer-events-none absolute right-4 bottom-4 hidden text-right text-xs leading-[18px] text-[#B8C7B5] @2xl:block">
            Glisser pour tourner, molette pour zoomer.
            <br />
            Clic sur un arbre pour sa fiche.
          </p>
        )
      )}

      {pinned !== null ? (
        <div className="absolute right-4 bottom-4">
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
