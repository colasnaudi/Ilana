/** Rampe séquentielle des arbres : paille (faible) → vert de pin → vert profond (fort). */
const STOPS: [number, number, number][] = [
  [0.95, 0.9, 0.62],
  [0.5, 0.69, 0.41],
  [0.12, 0.36, 0.29],
];
export const RAMP_CSS = "linear-gradient(90deg, #f2e69e, #7fb069, #1f5c4a)";
export const RESIN_RGB: [number, number, number] = [0.94, 0.66, 0.17];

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
