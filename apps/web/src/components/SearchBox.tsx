import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ApiError, geocode, searchParcel, type GeocodeOut } from "../api/client";
import { bbox, parseCadastralRef, type AreaGeometry } from "../lib/geo";
import { useStore } from "../store";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Recherche transmise par la page d'accueil (/carte?q=…), lue une seule fois. */
let initialHandled = false;
let initialQuery: string | null = new URLSearchParams(window.location.search).get("q");
function takeInitialQuery(): string | null {
  const q = initialQuery;
  initialQuery = null;
  if (q !== null) window.history.replaceState(null, "", window.location.pathname);
  return q?.trim() || null;
}

const around = (lon: number, lat: number, d: number): [number, number, number, number] => [
  lon - d,
  lat - d * 0.7,
  lon + d,
  lat + d * 0.7,
];

/**
 * Recherche : une adresse ou une commune (géocodage), ou directement une référence
 * cadastrale (« 40094 B 141 » ou identifiant à 14 caractères). Une fois la commune choisie,
 * section et numéro suffisent.
 */
export function SearchBox() {
  const listId = useId();
  const [initial] = useState(takeInitialQuery);
  const [text, setText] = useState(initial ?? "");
  const [open, setOpen] = useState(initial !== null);
  const [commune, setCommune] = useState<GeocodeOut | null>(null);
  const [section, setSection] = useState("");
  const [numero, setNumero] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [foundRef, setFoundRef] = useState<string | null>(null);
  const select = useStore((s) => s.select);
  const focusOn = useStore((s) => s.focusOn);

  const query = useDebounced(text.trim(), 300);
  const isRef = parseCadastralRef(query) !== null;
  const results = useQuery({
    queryKey: ["geocode", query],
    queryFn: () => geocode(query),
    enabled: query.length >= 3 && !isRef,
    staleTime: 60_000,
  });

  async function findParcel(insee: string, sec: string, num: string) {
    setBusy(true);
    setError(null);
    try {
      const p = await searchParcel(insee, sec, num);
      select({ kind: "parcel", parcel: p, geometry: p.geometry as AreaGeometry });
      setFoundRef(text.trim());
      focusOn(bbox(p.geometry as AreaGeometry));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "La recherche a échoué.");
    } finally {
      setBusy(false);
    }
  }

  function pick(r: GeocodeOut) {
    setOpen(false);
    setText(r.label);
    if (r.kind === "municipality" && r.citycode) {
      setCommune(r);
      focusOn(around(r.lon, r.lat, 0.04));
    } else {
      focusOn(around(r.lon, r.lat, 0.004));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const ref = parseCadastralRef(text);
    if (ref) {
      setOpen(false);
      void findParcel(ref.insee, ref.section, ref.numero);
    } else if (results.data?.[0]) {
      pick(results.data[0]);
    }
  }

  // Référence cadastrale venue de l'accueil : la parcelle s'affiche directement.
  useEffect(() => {
    const ref = initial ? parseCadastralRef(initial) : null;
    if (!ref || initialHandled) return;
    initialHandled = true; // StrictMode exécute les effets deux fois en développement
    queueMicrotask(() => void findParcel(ref.insee, ref.section, ref.numero));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showList = open && !isRef && query.length >= 3 && (results.data?.length ?? 0) > 0;

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} role="search" className="relative">
        <label htmlFor={`${listId}-q`} className="mb-1 block text-sm font-semibold">
          Où se trouve la parcelle ?
        </label>
        <input
          id={`${listId}-q`}
          type="search"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setCommune(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Commune, adresse ou 40094 B 141"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${listId}-list`}
          className="w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2.5 text-base placeholder:text-ink-muted"
        />
        {showList && (
          <ul
            id={`${listId}-list`}
            role="listbox"
            className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-line bg-surface-raised shadow-md"
          >
            {results.data!.map((r) => (
              <li key={`${r.label}-${r.lon}-${r.lat}`} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(r)}
                  className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left hover:bg-surface-sunken"
                >
                  <span>{r.label}</span>
                  <span className="shrink-0 text-xs text-ink-muted">
                    {r.kind === "municipality" ? "commune" : "adresse"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      {commune && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void findParcel(commune.citycode!, section, numero);
          }}
          className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
          aria-label={`Référence cadastrale à ${commune.label}`}
        >
          <label className="text-sm">
            <span className="mb-1 block">Section</span>
            <input
              value={section}
              onChange={(e) => setSection(e.target.value.toUpperCase())}
              maxLength={2}
              required
              placeholder="B"
              className="w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2 uppercase"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block">Numéro</span>
            <input
              value={numero}
              onChange={(e) => setNumero(e.target.value.replace(/\D/g, ""))}
              maxLength={4}
              required
              inputMode="numeric"
              placeholder="141"
              className="tabular w-full rounded-md border border-line-strong bg-surface-sunken px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-brand px-3 py-2 font-semibold text-on-brand hover:bg-brand/90 disabled:opacity-60"
          >
            {busy ? "…" : "Trouver"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {isRef && !commune && !busy && foundRef !== query && (
        <p className="text-sm text-ink-muted">Appuie sur Entrée pour afficher cette parcelle.</p>
      )}
    </div>
  );
}
