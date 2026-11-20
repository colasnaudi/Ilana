import {
  BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Géométries unitaires : hauteur 1, diamètre de houppier 1. Chaque instance est mise à
 * l'échelle (diamètre de houppier, hauteur, diamètre de houppier). Couleurs de sommets :
 * houppier blanc (teinté par la couleur d'instance), tronc brun foncé.
 */
const TRUNK: [number, number, number] = [0.33, 0.24, 0.17];
const CROWN: [number, number, number] = [1, 1, 1];

function painted(g: BufferGeometry, rgb: [number, number, number]): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const n = flat.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  flat.setAttribute("color", new BufferAttribute(c, 3));
  flat.deleteAttribute("uv");
  return flat;
}

/** Résineux : tronc + cône (houppier sur les 60 % supérieurs). Environ 50 triangles. */
export function coniferGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.035, 0.05, 0.5, 5, 1, true).translate(0, 0.25, 0);
  const crown = new ConeGeometry(0.5, 0.62, 8, 1).translate(0, 0.69, 0);
  return mergeGeometries([painted(trunk, TRUNK), painted(crown, CROWN)])!;
}

/** Feuillus : tronc + houppier arrondi (icosaèdre aplati). Environ 50 triangles. */
export function broadleafGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.04, 0.06, 0.5, 5, 1, true).translate(0, 0.25, 0);
  const crown = new IcosahedronGeometry(0.5, 1).scale(1, 0.85, 1).translate(0, 0.6, 0);
  return mergeGeometries([painted(trunk, TRUNK), painted(crown, CROWN)])!;
}
