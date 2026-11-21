import { useMemo, useState, type ReactNode } from "react";
import { nf } from "../lib/labels";
import data from "./escource.json";

type Tree = [x: number, y: number, h: number, crown: number];
const TREES = data.trees as Tree[];

// Rampe de hauteur d'Ilana : canopy-5 (plus bas) à canopy-1 (plus haut), sur fond night.
const CANOPY = ["#2f5d3f", "#3e9a62", "#5fbf7a", "#8be38f", "#c9f27b"];
const NIGHT = "#0e1d15";
const SCAN_S = 1.6;

/**
 * Houppiers vus du ciel, chacun percé de sa cime (comme le logo) : les vrais arbres repérés
 * sur la parcelle d'exemple. Apparition unique, du nord au sud, comme un balayage du relevé.
 */
export function CrownMap({ overlay }: { overlay?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const { lo, hi, sorted } = useMemo(() => {
    const hs = TREES.map((t) => t[2]).sort((a, b) => a - b);
    // Bornes robustes (2e et 98e centiles), comme la légende de la 3D.
    const lo = hs[Math.floor(0.02 * (hs.length - 1))]!;
    const hi = hs[Math.ceil(0.98 * (hs.length - 1))]!;
    // Les plus hauts dessinés en dernier : leur houppier recouvre les voisins.
    const sorted = TREES.map((_, i) => i).sort((a, b) => TREES[a]![2] - TREES[b]![2]);
    return { lo, hi, sorted };
  }, []);
  const color = (h: number) => {
    const t = Math.min(Math.max((h - lo) / (hi - lo), 0), 0.999);
    return CANOPY[Math.floor(t * CANOPY.length)]!;
  };
  const pad = 6;
  const W = data.width + 2 * pad;
  const H = data.height + 2 * pad;
  const outline = data.outline.map(([x, y]) => `${x! + pad},${y! + pad}`).join(" ");
  const t = hover !== null ? TREES[hover]! : null;
  const hMin = Math.min(...TREES.map((x) => x[2]));
  const hMax = Math.max(...TREES.map((x) => x[2]));

  return (
    <figure className="crown-map">
      <div className="relative overflow-hidden rounded-[24px] bg-night p-4 shadow-md sm:p-7">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`Vue du ciel de la parcelle B 141 à Escource : ${nf(TREES.length)} houppiers repérés dans le relevé LiDAR, de ${nf(hMin, 0)} à ${nf(hMax, 0)} m de haut.`}
          onPointerLeave={() => setHover(null)}
        >
          <polygon
            points={outline}
            fill="#16291e"
            stroke="#e89a55"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <g>
            {sorted.map((i) => {
              const [x, y, h, d] = TREES[i]!;
              return (
                <g
                  key={i}
                  className="crown"
                  style={{ animationDelay: `${((y / data.height) * SCAN_S).toFixed(2)}s` }}
                  onPointerEnter={() => setHover(i)}
                >
                  <circle
                    cx={x + pad}
                    cy={y + pad}
                    r={Math.max(d / 2, 0.8)}
                    fill={hover === i ? "#e89a55" : color(h)}
                    stroke={NIGHT}
                    strokeWidth={0.35}
                  />
                  <circle cx={x + pad} cy={y + pad} r={0.45} fill={NIGHT} />
                </g>
              );
            })}
          </g>
          <rect
            className="scan-line"
            x={0}
            y={0}
            width={W}
            height={1.2}
            fill="#c9f27b"
            style={{ ["--scan-h" as string]: `${H}px` }}
          />
        </svg>
        {t && (
          <p
            className="pointer-events-none absolute top-3 right-3 rounded-md bg-surface-raised px-3 py-2 text-sm shadow-md"
            aria-hidden
          >
            Arbre de <span className="tabular font-semibold">{nf(t[2], 1)} m</span>, houppier de{" "}
            <span className="tabular">{nf(t[3], 1)} m</span>
          </p>
        )}
        {overlay}
        <div className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-surface-raised/90 px-3 py-2 text-xs">
          <p className="mb-1 font-semibold">Hauteur des arbres</p>
          <div
            className="h-2 w-36 rounded-pill"
            style={{ background: `linear-gradient(90deg, ${CANOPY.join(", ")})` }}
            aria-hidden
          />
          <div className="tabular mt-0.5 flex justify-between text-ink-muted">
            <span>{nf(lo, 0)} m</span>
            <span>{nf(hi, 0)} m</span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-ink-muted">
        Parcelle B 141 à Escource (Landes) : {nf(TREES.length)} arbres repérés par Ilana, de{" "}
        {nf(hMin, 0)} à {nf(hMax, 0)} m. Relevé LiDAR HD de l'IGN du 22 août 2023. Survole ou touche
        un houppier pour lire sa hauteur.
      </figcaption>
    </figure>
  );
}
