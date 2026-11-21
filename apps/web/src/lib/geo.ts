/** Utilitaires géographiques purs (WGS84, lon/lat). */

export type Position = [number, number];
export type PolygonGeometry = { type: "Polygon"; coordinates: Position[][] };
export type MultiPolygonGeometry = { type: "MultiPolygon"; coordinates: Position[][][] };
export type AreaGeometry = PolygonGeometry | MultiPolygonGeometry;

const R = 6378137; // rayon équatorial WGS84 (m)
const rad = (d: number) => (d * Math.PI) / 180;

/** Aire signée d'un anneau sur la sphère (m²), formule de Chamberlain & Duquette. */
function ringArea(ring: Position[]): number {
  let total = 0;
  const n = ring.length;
  if (n < 3) return 0;
  for (let i = 0; i < n; i++) {
    const [lon1, lat1] = ring[i]!;
    const [lon2, lat2] = ring[(i + 1) % n]!;
    total += rad(lon2 - lon1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return (total * R * R) / 2;
}

function polygonArea(rings: Position[][]): number {
  if (rings.length === 0) return 0;
  let a = Math.abs(ringArea(rings[0]!));
  for (const hole of rings.slice(1)) a -= Math.abs(ringArea(hole));
  return a;
}

/** Surface en hectares (approximation sphérique, < 0,5 % d'écart avec le Lambert-93). */
export function areaHa(g: AreaGeometry): number {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return polys.reduce((s, p) => s + polygonArea(p), 0) / 10_000;
}

export function bbox(g: AreaGeometry): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of polys)
    for (const ring of p)
      for (const [x, y] of ring) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
  return [minX, minY, maxX, maxY];
}

/** Polygone fermé à partir des sommets dessinés (au moins 3). */
export function closeRing(points: Position[]): PolygonGeometry | null {
  if (points.length < 3) return null;
  const first = points[0]!;
  return { type: "Polygon", coordinates: [[...points, [first[0], first[1]]]] };
}

/** Le tracé se recoupe-t-il ? (segments non adjacents qui se croisent) */
export function selfIntersects(points: Position[]): boolean {
  const n = points.length;
  if (n < 4) return false;
  const seg = (i: number): [Position, Position] => [points[i]!, points[(i + 1) % n]!];
  const cross = (o: Position, a: Position, b: Position) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      const [p1, p2] = seg(i);
      const [q1, q2] = seg(j);
      const d1 = cross(q1, q2, p1);
      const d2 = cross(q1, q2, p2);
      const d3 = cross(p1, p2, q1);
      const d4 = cross(p1, p2, q2);
      if (d1 * d2 < 0 && d3 * d4 < 0) return true;
    }
  }
  return false;
}

export type CadastralRef = { insee: string; section: string; numero: string };

/**
 * Reconnaît une référence cadastrale saisie librement :
 * identifiant complet « 400940000B0141 », ou « 40094 B 141 », « 40094-0B-0141 »…
 */
export function parseCadastralRef(text: string): CadastralRef | null {
  const t = text.trim().toUpperCase();
  const idu = /^(\d[\dAB]\d{3})(\d{3})([0-9A-Z]{2})(\d{4})$/.exec(t);
  if (idu) return { insee: idu[1]!, section: idu[3]!, numero: idu[4]! };
  const parts = /^(\d[\dAB]\d{3})[\s\-/:]+([0-9A-Z]{1,2})[\s\-/:]+(\d{1,4})$/.exec(t);
  if (parts) return { insee: parts[1]!, section: parts[2]!, numero: parts[3]! };
  return null;
}

/** Commune écrite en toutes lettres, suivie de la section et du numéro : « Escource B 141 ». */
export type CommuneRef = { commune: string; section: string; numero: string };

export function parseCommuneRef(text: string): CommuneRef | null {
  const m =
    /^(.*?[^\d\s].*?)[\s,]+(?:section\s+)?([0-9]?[A-Za-z]{1,2})[\s\-/:,]*(?:n°\s*)?(\d{1,4})$/i.exec(
      text.trim(),
    );
  if (!m || parseCadastralRef(text)) return null;
  const commune = m[1]!.trim();
  if (commune.length < 2) return null;
  return { commune, section: m[2]!.toUpperCase(), numero: m[3]! };
}

/** Formatage français : 2,43 ha ; 1 250 m². */
export function formatArea(ha: number): string {
  if (ha < 1) {
    return `${Math.round(ha * 10_000).toLocaleString("fr-FR")} m²`;
  }
  return `${ha.toLocaleString("fr-FR", { maximumFractionDigits: 2, minimumFractionDigits: 2 })} ha`;
}

/** Point dans un anneau (lancer de rayon). Coordonnées planes quelconques. */
export function pointInRing(x: number, y: number, ring: ArrayLike<Position>): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Point dans un polygone ou multipolygone (trous compris). */
export function pointInArea(x: number, y: number, g: AreaGeometry): boolean {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of polys) {
    if (!p[0] || !pointInRing(x, y, p[0])) continue;
    if (p.slice(1).some((hole) => pointInRing(x, y, hole))) continue;
    return true;
  }
  return false;
}

/** Ajoute des points le long d'un anneau pour qu'aucun segment ne dépasse `step`. */
export function densifyRing(ring: Position[], step: number): Position[] {
  const out: Position[] = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 0; k < n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  if (ring.length) out.push(ring[ring.length - 1]!);
  return out;
}
