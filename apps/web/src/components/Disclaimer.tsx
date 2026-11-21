export function Disclaimer() {
  return (
    <p role="note" className="text-xs leading-relaxed text-ink-muted">
      <strong className="font-semibold text-ink">Estimation indicative.</strong> Calculée
      automatiquement à partir des relevés LiDAR de l'IGN, de la BD Forêt et de coefficients encore
      à calibrer. Elle ne remplace pas l'avis d'un expert forestier.
    </p>
  );
}
