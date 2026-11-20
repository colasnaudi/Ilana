import { useEffect, useRef, useState } from "react";

/**
 * Valeur mise à jour au plus une fois tous les `ms` millisecondes, avec mise à jour finale
 * garantie. Sert à limiter les recalculs complets (estimation, couleurs) pendant l'arrivée
 * des lots d'arbres : sans cela, le coût total croît comme le carré du nombre d'arbres.
 */
export function useThrottled<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value);
  const last = useRef(0);
  useEffect(() => {
    const wait = Math.max(0, last.current + ms - performance.now());
    const t = setTimeout(() => {
      last.current = performance.now();
      setOut(value);
    }, wait);
    return () => clearTimeout(t);
  }, [value, ms]);
  return out;
}
