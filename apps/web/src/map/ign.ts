/** Fonds IGN (WMTS Géoplateforme, voir docs/data-sources.md). Accès direct : CORS autorisé. */

const WMTS = "https://data.geopf.fr/wmts";

export function wmtsTiles(layer: string, style: string, format: string): string {
  const params = new URLSearchParams({
    SERVICE: "WMTS",
    REQUEST: "GetTile",
    VERSION: "1.0.0",
    LAYER: layer,
    STYLE: style,
    TILEMATRIXSET: "PM",
    FORMAT: format,
  });
  // Les gabarits {z}/{y}/{x} ne doivent pas être encodés.
  return `${WMTS}?${params}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
}

export const IGN = {
  ortho: wmtsTiles("ORTHOIMAGERY.ORTHOPHOTOS", "normal", "image/jpeg"),
  plan: wmtsTiles("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "normal", "image/png"),
  cadastre: wmtsTiles("CADASTRALPARCELS.PARCELLAIRE_EXPRESS", "PCI vecteur", "image/png"),
};

export const ATTRIBUTION =
  '© <a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN</a> — Licence Ouverte';

/** Zone pilote : massif landais. */
export const INITIAL_VIEW = { center: [-0.95, 44.25] as [number, number], zoom: 9.2 };

/** En dessous de ce zoom, un clic ne sélectionne pas de parcelle (trop imprécis). */
export const MIN_SELECT_ZOOM = 14;
