import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "../api/client";

/** Témoin discret de l'état des services (pied du panneau). */
export function ServiceStatusList() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 15_000,
  });
  if (isPending) return null;
  const ok = !isError && data.status === "ok";
  const down = isError
    ? error.message
    : Object.entries(data.services)
        .filter(([, s]) => s.status !== "ok")
        .map(
          ([k]) =>
            ({ database: "base de données", redis: "file de calcul", worker: "moteur de calcul" })[
              k
            ] ?? k,
        )
        .join(", ");
  return (
    <p className="flex items-center gap-2 text-xs text-ink-muted" role="status">
      <span aria-hidden className={`size-2 rounded-full ${ok ? "bg-success" : "bg-danger"}`} />
      {ok ? "Services opérationnels" : isError ? down : `Indisponible : ${down}`}
    </p>
  );
}
