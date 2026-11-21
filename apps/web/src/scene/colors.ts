/**
 * Rampe de hauteur d'Ilana (canopy-5, plus bas et sombre, à canopy-1, plus haut et clair),
 * conçue pour le fond « night » de la scène. Valeurs de design-system/tokens.css.
 */
const CANOPY = ["#2f5d3f", "#3e9a62", "#5fbf7a", "#8be38f", "#c9f27b"];
const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];
const STOPS = CANOPY.map(rgb);
export const RAMP_CSS = `linear-gradient(90deg, ${CANOPY.join(", ")})`;
/** Arbre survolé ou épinglé : résine du thème sombre (lisible sur night). */
export const RESIN_HEX = "#e89a55";
export const RESIN_RGB = rgb(RESIN_HEX);

export function ramp(t: number): [number, number, number] {
  const u = Math.min(Math.max(t, 0), 1) * (STOPS.length - 1);
  const i = Math.min(Math.floor(u), STOPS.length - 2);
  const f = u - i;
  const a = STOPS[i]!;
  const b = STOPS[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Bornes robustes (2e et 98e centiles) pour que quelques valeurs extrêmes n'écrasent pas la rampe. */
export function robustDomain(values: ArrayLike<number>): [number, number] {
  const n = values.length;
  if (n === 0) return [0, 1];
  const sorted = Float64Array.from(values).sort();
  const lo = sorted[Math.floor(0.02 * (n - 1))]!;
  const hi = sorted[Math.ceil(0.98 * (n - 1))]!;
  return hi > lo ? [lo, hi] : [lo, lo + 1];
}

/** Couleurs RVB (0-1) par arbre ; arbres surlignés en résine. */
export function treeColors(
  values: ArrayLike<number>,
  domain: [number, number],
  highlight: (number | null)[],
  out?: Float32Array,
): Float32Array {
  const n = values.length;
  const colors = out && out.length >= n * 3 ? out : new Float32Array(n * 3);
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  for (let i = 0; i < n; i++) {
    const [r, g, b] = ramp((values[i]! - lo) / span);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  for (const h of highlight) {
    if (h !== null && h < n) colors.set(RESIN_RGB, h * 3);
  }
  return colors;
}
