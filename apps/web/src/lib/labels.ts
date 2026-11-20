/** Libellés d'interface (français). */

export const STAGE_LABELS: Record<string, string> = {
  file: "En attente d'un moteur de calcul",
  emprise: "Préparation de la zone",
  telechargement: "Téléchargement des relevés LiDAR de l'IGN",
  mnt: "Calcul du relief du sol",
  mns: "Calcul de la surface des cimes",
  mnh: "Calcul de la hauteur de la végétation",
  detection: "Repérage des arbres",
  termine: "Terminé",
};

export const stageLabel = (stage: string | null | undefined) =>
  (stage && STAGE_LABELS[stage]) ?? "Traitement en cours";

export const nf = (v: number, digits = 0) =>
  v.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
