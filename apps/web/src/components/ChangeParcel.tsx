import { useStore } from "../store";
import { SearchIcon } from "./icons";

/**
 * Revenir au choix d'une parcelle : la sélection est levée et la barre de recherche reprend la
 * main (curseur dedans, texte sélectionné), prête pour une nouvelle saisie.
 */
export function ChangeParcelButton() {
  const select = useStore((s) => s.select);
  const requestSearch = useStore((s) => s.requestSearch);
  return (
    <button
      type="button"
      onClick={() => {
        select(null);
        requestSearch();
      }}
      className="flex shrink-0 items-center gap-1.5 rounded-md border border-line-strong bg-surface-raised px-3 py-1.5 text-sm font-bold whitespace-nowrap text-ink hover:bg-surface-sunken"
    >
      <SearchIcon size={16} />
      Changer de parcelle
    </button>
  );
}
