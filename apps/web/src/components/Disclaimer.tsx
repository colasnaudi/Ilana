export function Disclaimer() {
  return (
    <p role="note" className="text-xs leading-relaxed text-ink-muted">
      <strong className="font-semibold text-ink">Estimation indicative.</strong> Calculée à partir
      des relevés LiDAR de l'IGN, de la BD Forêt et de coefficients encore à calibrer : elle ne
      remplace pas l'avis d'un expert forestier.{" "}
      <a href="/#limites" className="font-semibold text-accent underline underline-offset-2">
        En savoir plus
      </a>
    </p>
  );
}
