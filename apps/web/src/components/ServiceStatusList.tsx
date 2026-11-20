import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "../api/client";

const LABELS: Record<string, string> = {
  database: "Base de données",
  redis: "File de traitement",
  worker: "Moteur de calcul",
};

function Dot({ ok }: { ok: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2.5 rounded-full ${ok ? "bg-pin-500" : "bg-ecorce-500"}`}
    />
  );
}

export function ServiceStatusList() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 10_000,
  });

  if (isPending) return <p className="text-sm text-pin-700">Vérification des services…</p>;
  if (isError)
    return (
      <p className="text-sm text-ecorce-700" role="alert">
        L'API ne répond pas. Vérifiez que les services sont démarrés.
      </p>
    );

  return (
    <ul className="divide-y divide-pin-900/10" aria-label="État des services">
      {Object.entries(data.services).map(([key, s]) => (
        <li key={key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
          <span className="flex items-center gap-2.5">
            <Dot ok={s.status === "ok"} />
            {LABELS[key] ?? key}
          </span>
          <span className={s.status === "ok" ? "text-pin-700" : "text-ecorce-700"}>
            {s.status === "ok" ? "opérationnel" : "indisponible"}
          </span>
        </li>
      ))}
    </ul>
  );
}
