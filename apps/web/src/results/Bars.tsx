import { useId, useState, type ReactNode } from "react";
import { nf } from "../lib/labels";
import { niceTicks } from "./scale";

/** Hauteurs : vert de la rampe canopy d'Ilana (lien avec la 3D). */
const BAR = "var(--canopy-4)";
const GRID = "var(--line)";

/** Rectangle à extrémité de donnée arrondie (4 px), base carrée. */
function barPath(x: number, y: number, w: number, h: number, orient: "up" | "right"): string {
  const r = Math.min(4, orient === "up" ? h : w, (orient === "up" ? w : h) / 2);
  if (h <= 0 || w <= 0) return "";
  if (orient === "up") {
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

/** Infobulle positionnée en coordonnées CSS (pourcentages du graphique). */
function Tooltip({ left, top, children }: { left: string; top: string; children: ReactNode }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-sm bg-brand px-2 py-1 text-xs whitespace-nowrap text-on-brand"
      style={{ left, top: `calc(${top} - 6px)` }}
    >
      {children}
    </div>
  );
}

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-ink-muted">Voir le tableau</summary>
      <table className="tabular mt-1 w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left text-ink-muted">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`font-normal ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} className={i ? "text-right" : ""}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Histogramme des hauteurs (une série : pas de légende, le titre la nomme). */
export function HeightHistogram({ counts: all, binM }: { counts: number[]; binM: number }) {
  const id = useId();
  // Les classes vides en tête (sous les plus petits arbres) sont retirées de l'axe.
  const first = Math.max(
    0,
    all.findIndex((c) => c > 0),
  );
  const counts = all.slice(first);
  const [hover, setHover] = useState<number | null>(null);
  const W = 330;
  const H = 130;
  const pad = { l: 34, r: 4, t: 8, b: 20 };
  const max = Math.max(1, ...counts);
  const ticks = niceTicks(max, 3);
  const top = ticks.at(-1)!;
  const n = Math.max(counts.length, 1);
  const slot = (W - pad.l - pad.r) / n;
  const bw = Math.min(24, slot - 2); // 2 px d'écart entre colonnes
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const every = n > 12 ? 2 : 1;
  const label = (i: number) => `${nf((i + first) * binM)}–${nf((i + first + 1) * binM)} m`;

  return (
    <figure aria-labelledby={id}>
      <figcaption id={id} className="mb-1 text-sm font-semibold">
        Nombre d'arbres par classe de hauteur
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label="Histogramme des hauteurs"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text
                x={pad.l - 6}
                y={y(t) + 3.5}
                textAnchor="end"
                className="fill-ink-muted text-[10px]"
              >
                {nf(t)}
              </text>
            </g>
          ))}
          {counts.map((c, i) => {
            const x = pad.l + i * slot + (slot - bw) / 2;
            return (
              <g
                key={i}
                tabIndex={0}
                aria-label={`${label(i)} : ${nf(c)} arbres`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              >
                <rect
                  x={pad.l + i * slot}
                  y={pad.t}
                  width={slot}
                  height={H - pad.t - pad.b}
                  fill="transparent"
                />
                <path
                  d={barPath(x, y(c), bw, y(0) - y(c), "up")}
                  fill={BAR}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
                {i % every === 0 && (
                  <text
                    x={pad.l + i * slot}
                    y={H - 6}
                    textAnchor="middle"
                    className="fill-ink-muted text-[10px]"
                  >
                    {nf((i + first) * binM)}
                  </text>
                )}
              </g>
            );
          })}
          <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-ink-muted text-[10px]">
            m
          </text>
        </svg>
        {hover !== null && (
          <Tooltip
            left={`${((pad.l + (hover + 0.5) * slot) / W) * 100}%`}
            top={`${(y(counts[hover]!) / H) * 100}%`}
          >
            {label(hover)} : <span className="tabular">{nf(counts[hover]!)}</span> arbres
          </Tooltip>
        )}
      </div>
      <DataTable
        caption="Nombre d'arbres par classe de hauteur"
        head={["Hauteur", "Arbres"]}
        rows={counts.map((c, i) => [label(i), nf(c)])}
      />
    </figure>
  );
}

export type CategoryBar = {
  code: string;
  label: string;
  range: string;
  count: number;
  volume: number;
  valueLow: number;
  valueHigh: number;
};

/** Volume par catégorie de diamètre : barres horizontales, valeur au bout de la barre. */
export function CategoryBars({ items }: { items: CategoryBar[] }) {
  const id = useId();
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1e-9, ...items.map((c) => c.volume));
  return (
    <figure aria-labelledby={id}>
      <figcaption id={id} className="mb-2 text-sm font-semibold">
        Volume par catégorie de diamètre
      </figcaption>
      <ul className="space-y-2.5">
        {items.map((c) => (
          <li
            key={c.code}
            tabIndex={0}
            onMouseEnter={() => setHover(c.code)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(c.code)}
            onBlur={() => setHover(null)}
            className="relative outline-none"
          >
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>
                {c.label} <span className="text-ink-muted">{c.range}</span>
              </span>
              <span className="tabular text-ink-muted">{nf(c.count)} arbres</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              {/* Barre en HTML : extrémité de donnée arrondie (4 px), base carrée. */}
              <div className="h-2.5 min-w-0 flex-1" aria-hidden>
                <div
                  className="h-full rounded-r-[4px] bg-resin"
                  style={{ width: `${Math.max(1, (c.volume / max) * 100)}%` }}
                />
              </div>
              <span className="tabular w-16 shrink-0 text-right text-sm">{nf(c.volume)} m³</span>
            </div>
            {hover === c.code && (
              <div
                role="tooltip"
                className="absolute right-0 bottom-full z-10 mb-1 rounded-sm bg-brand px-2 py-1 text-xs text-on-brand"
              >
                Valeur :{" "}
                <span className="tabular">
                  {nf(c.valueLow)} à {nf(c.valueHigh)} €
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
      <DataTable
        caption="Volume et valeur par catégorie de diamètre"
        head={["Catégorie", "Arbres", "Volume", "Valeur"]}
        rows={items.map((c) => [
          `${c.label} (${c.range})`,
          nf(c.count),
          `${nf(c.volume)} m³`,
          `${nf(c.valueLow)}–${nf(c.valueHigh)} €`,
        ])}
      />
    </figure>
  );
}
