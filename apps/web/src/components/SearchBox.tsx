import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ApiError, geocode, searchParcel, type GeocodeOut } from "../api/client";
import { bbox, parseCadastralRef, parseCommuneRef, type AreaGeometry } from "../lib/geo";
import { parcelRecent, placeRecent, useRecent, type RecentSearch } from "../recent";
import { useSession } from "../session";
import { useStore } from "../store";
import { CloseIcon, ParcelIcon, PinIcon, SearchIcon } from "./icons";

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
/** Une seule recherche initiale (StrictMode exécute les effets deux fois en développement). */
function claimInitial(): boolean {
  if (initialHandled) return false;
  initialHandled = true;
  return true;
}
function takeInitialQuery(): string | null {
  const q = initialQuery;
  initialQuery = null;
  if (q !== null) {
    const u = new URL(window.location.href);
    u.searchParams.delete("q");
    window.history.replaceState(null, "", u.pathname + u.search);
  }
  return q?.trim() || null;
}

const around = (lon: number, lat: number, d: number): [number, number, number, number] => [
  lon - d,
  lat - d * 0.7,
  lon + d,
  lat + d * 0.7,
];

type Option =
  | { kind: "parcel"; id: string; insee: string; section: string; numero: string; place: string }
  | { kind: "place"; id: string; r: GeocodeOut };

/**
 * Une seule barre de recherche : référence cadastrale (« 40094 B 141 », identifiant à
 * 14 caractères, ou « Escource B 141 »), commune ou adresse. Suggestions groupées, au clavier
 * (flèches, Entrée, Échap) comme à la souris.
 */
export function SearchBox() {
  const id = useId();
  const [initial] = useState(takeInitialQuery);
  const [text, setText] = useState(initial ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const select = useStore((s) => s.select);
  const focusOn = useStore((s) => s.focusOn);
  const searchSeq = useStore((s) => s.searchSeq);
  const setPanel = useStore((s) => s.setPanel);
  const recent = useRecent((s) => s.items);
  const addRecent = useRecent((s) => s.add);
  const removeRecent = useRecent((s) => s.remove);
  const clearRecent = useRecent((s) => s.clear);
  const qc = useQueryClient();
  // Flèches utilisées sur des suggestions à jour : Entrée prend celle qui est surlignée.
  const [navigated, setNavigated] = useState(false);

  const query = useDebounced(text.trim(), 250);
  const direct = parseCadastralRef(query);
  const communeRef = direct ? null : parseCommuneRef(query);
  const places = useQuery({
    queryKey: ["geocode", query],
    queryFn: () => geocode(query),
    enabled: query.length >= 3 && !direct && !communeRef,
    staleTime: 60_000,
  });
  const commune = useQuery({
    queryKey: ["geocode", communeRef?.commune],
    queryFn: () => geocode(communeRef!.commune),
    enabled: communeRef !== null,
    staleTime: 60_000,
  });

  const all = useMemo<Option[]>(() => {
    if (direct) return [{ kind: "parcel", id: "p", ...direct, place: `commune ${direct.insee}` }];
    if (communeRef) {
      const towns = (commune.data ?? []).filter((r) => r.kind === "municipality" && r.citycode);
      return towns.slice(0, 3).map((r, i) => ({
        kind: "parcel",
        id: `p${i}`,
        insee: r.citycode!,
        section: communeRef.section,
        numero: communeRef.numero,
        place: `${r.label} (${r.citycode})`,
      }));
    }
    return (places.data ?? []).map((r, i) => ({ kind: "place", id: `g${i}`, r }));
  }, [direct, communeRef, commune.data, places.data]);

  // Pendant la saisie, les suggestions de la recherche précédente ne valent plus rien :
  // on ne montre (et ne choisit) que celles du texte affiché.
  const fresh = query === text.trim();
  const options = fresh ? all : [];

  const geocodeNow = (q: string) =>
    qc.fetchQuery({ queryKey: ["geocode", q], queryFn: () => geocode(q), staleTime: 60_000 });

  async function findParcel(insee: string, sec: string, num: string) {
    setBusy(true);
    setError(null);
    setHint(null);
    try {
      const p = await searchParcel(insee, sec, num);
      // Nouvelle parcelle : le panneau repart de sa fiche (résultats précédents refermés).
      setPanel("parcel");
      select({ kind: "parcel", parcel: p, geometry: p.geometry as AreaGeometry });
      addRecent(parcelRecent(p.code_insee, p.section, p.numero, p.commune));
      focusOn(bbox(p.geometry as AreaGeometry));
      setOpen(false);
      input.current?.blur();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "La recherche a échoué.");
      setOpen(false); // le message prend la place des suggestions
    } finally {
      setBusy(false);
    }
  }

  function pick(o: Option) {
    if (o.kind === "parcel") {
      void findParcel(o.insee, o.section, o.numero);
      return;
    }
    const r = o.r;
    // Nouvelle recherche d'un lieu : le volet de la parcelle précédente se referme (sélection
    // et résultats levés, retour à la carte au lieu de la 3D) et la carte montre le lieu.
    setPanel("parcel");
    select(null);
    useSession.getState().setView("map");
    addRecent(placeRecent(r));
    if (r.kind === "municipality" && r.citycode) {
      focusOn(around(r.lon, r.lat, 0.04));
      setText(`${r.label} `);
      setHint(`Ajoute la section et le numéro, par exemple « ${r.label} B 141 ».`);
      input.current?.focus();
    } else {
      focusOn(around(r.lon, r.lat, 0.004));
      setText(r.label);
      setOpen(false);
    }
  }

  /** Entrée : cherche le texte tel qu'il est écrit, sans attendre les suggestions. */
  async function submit() {
    const t = text.trim();
    const highlighted = options[Math.min(active, options.length - 1)];
    if (navigated && highlighted) return pick(highlighted);
    const ref = parseCadastralRef(t);
    if (ref) return findParcel(ref.insee, ref.section, ref.numero);
    if (t.length < 2) return;
    const cref = parseCommuneRef(t);
    setBusy(true);
    setError(null);
    try {
      const results = await geocodeNow(cref ? cref.commune : t);
      if (cref) {
        const town = results.find((r) => r.kind === "municipality" && r.citycode);
        if (!town) {
          setError(`Aucune commune ne correspond à « ${cref.commune} ».`);
          setOpen(false);
          return;
        }
        await findParcel(town.citycode!, cref.section, cref.numero);
      } else if (results[0]) {
        pick({ kind: "place", id: "g0", r: results[0] });
      } else {
        setError("Aucun lieu ne correspond à cette recherche.");
        setOpen(false);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "La recherche a échoué.");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  function replay(r: RecentSearch) {
    setText(
      r.kind === "parcel"
        ? `${r.insee} ${r.section.replace(/^0/, "")} ${Number(r.numero)}`
        : r.label,
    );
    if (r.kind === "parcel") void findParcel(r.insee, r.section, r.numero);
    else pick({ kind: "place", id: "r", r: r.place });
  }

  // « Changer de parcelle » : la recherche reprend la main, texte sélectionné.
  useEffect(() => {
    if (searchSeq === 0) return;
    input.current?.focus();
    input.current?.select();
  }, [searchSeq]);

  // Référence cadastrale venue de l'accueil : la parcelle s'affiche directement.
  useEffect(() => {
    const ref = initial ? parseCadastralRef(initial) : null;
    if (!ref || !claimInitial()) return;
    queueMicrotask(() => void findParcel(ref.insee, ref.section, ref.numero));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setNavigated(true);
      const n = options.length || 1;
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showRecent = open && text.trim().length < 3 && recent.length > 0;
  const loading = !fresh || ((places.isFetching || commune.isFetching) && options.length === 0);
  const showList =
    open && text.trim().length >= 3 && (options.length > 0 || loading || communeRef !== null);
  const parcels = options.filter((o) => o.kind === "parcel");
  const towns = options.filter((o) => o.kind === "place" && o.r.kind === "municipality");
  const addresses = options.filter((o) => o.kind === "place" && o.r.kind !== "municipality");
  const optId = (o: Option) => `${id}-${o.id}`;
  const current = options[Math.min(active, options.length - 1)];

  const renderRow = (o: Option) => {
    const selected = current?.id === o.id;
    return (
      <li
        key={o.id}
        id={optId(o)}
        role="option"
        aria-selected={selected}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pick(o)}
        onMouseEnter={() => setActive(options.indexOf(o))}
        className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 ${
          selected ? "bg-accent-soft" : ""
        }`}
      >
        {o.kind === "parcel" ? (
          <>
            <ParcelIcon className="shrink-0 text-ink" />
            <span className="min-w-0 flex-1">
              <span className="font-bold">
                Section {o.section.replace(/^0/, "")}, n° {Number(o.numero)}
              </span>
              <span className="text-ink-muted">, {o.place}</span>
            </span>
            {selected && <span className="shrink-0 text-xs text-ink-muted">Entrée</span>}
          </>
        ) : (
          <>
            <PinIcon className="shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1 truncate">{o.r.label}</span>
            {o.r.kind === "municipality" && (
              <span className="shrink-0 text-xs text-ink-muted">Centrer la carte</span>
            )}
          </>
        )}
      </li>
    );
  };
  const renderGroup = (label: string, items: Option[]) =>
    items.length === 0 ? null : (
      <li key={label} role="presentation">
        <p className="px-3 pt-2 pb-1 text-xs font-bold text-ink-muted">{label}</p>
        <ul role="group" aria-label={label}>
          {items.map(renderRow)}
        </ul>
      </li>
    );

  return (
    <div
      role="search"
      className="relative w-full"
      // Le panneau se ferme quand le focus quitte la recherche (pas quand il passe sur un
      // bouton des recherches récentes).
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={`${id}-q`} className="sr-only">
        Où se trouve la parcelle ?
      </label>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted" />
      <input
        ref={input}
        id={`${id}-q`}
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
          setNavigated(false);
          setError(null);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Commune, adresse ou 40094 B 141"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && current ? optId(current) : undefined}
        aria-busy={busy}
        className="w-full rounded-md border border-line-strong bg-surface-sunken py-2.5 pr-3 pl-11 text-base placeholder:text-ink-muted focus:border-accent focus:bg-surface-raised"
      />
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Suggestions"
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface-raised p-2 shadow-md"
        >
          {hint && !communeRef && (
            <li role="presentation" className="px-3 py-2 text-sm font-semibold text-ink">
              {hint}
            </li>
          )}
          {loading && <li className="px-3 py-2 text-sm text-ink-muted">Recherche…</li>}
          {fresh && communeRef && !loading && parcels.length === 0 && (
            <li className="px-3 py-2 text-sm text-ink-muted">
              Aucune commune ne correspond à « {communeRef.commune} ».
            </li>
          )}
          {renderGroup(direct ? "Parcelle" : "Parcelle cadastrale", parcels)}
          {renderGroup("Communes", towns)}
          {renderGroup("Adresses", addresses)}
          <li
            role="presentation"
            className="mt-1 border-t border-line px-3 pt-2 pb-1 text-sm text-ink-muted"
          >
            Astuce : tape directement « 40094 B 141 » ou « Escource B 141 ».
          </li>
        </ul>
      )}
      {showRecent && (
        <section
          aria-labelledby={`${id}-recent`}
          className="absolute inset-x-0 top-full z-30 mt-2 rounded-lg border border-line bg-surface-raised p-2 shadow-md"
        >
          <div className="flex items-baseline justify-between px-3 pt-1.5 pb-1">
            <h2 id={`${id}-recent`} className="text-xs font-bold text-ink-muted">
              Recherches récentes
            </h2>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                clearRecent();
                input.current?.focus();
              }}
              className="rounded-sm px-1.5 py-0.5 text-xs font-bold text-accent underline underline-offset-2"
            >
              Tout effacer
            </button>
          </div>
          <ul>
            {recent.map((r) => (
              <li key={r.key} className="flex items-center rounded-md hover:bg-surface-sunken">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => replay(r)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-3 py-2.5 text-left"
                >
                  {r.kind === "parcel" ? (
                    <ParcelIcon className="shrink-0 text-ink" />
                  ) : (
                    <PinIcon className="shrink-0 text-ink-muted" />
                  )}
                  <span className="truncate">{r.label}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    removeRecent(r.key);
                    input.current?.focus();
                  }}
                  aria-label={`Retirer « ${r.label} » des recherches récentes`}
                  title="Retirer"
                  className="mr-1 grid size-9 shrink-0 place-items-center rounded-sm text-ink-muted hover:bg-line hover:text-ink"
                >
                  <CloseIcon size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!showList && !showRecent && (error || hint) && (
        <p
          role={error ? "alert" : "status"}
          className={`absolute inset-x-0 top-full z-30 mt-2 rounded-md px-3 py-2 text-sm shadow-md ${
            error ? "bg-danger text-white" : "bg-brand text-on-brand"
          }`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
