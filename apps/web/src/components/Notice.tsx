import { useStore } from "../store";

export function Notice() {
  const notice = useStore((s) => s.notice);
  const notify = useStore((s) => s.notify);
  if (!notice) return null;
  const error = notice.tone === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-md px-4 py-2.5 text-sm shadow-md ${
        error ? "bg-danger text-white" : "bg-brand text-on-brand"
      }`}
    >
      <p className="flex-1">{notice.text}</p>
      <button
        type="button"
        onClick={() => notify(null)}
        className="-mr-1 rounded-sm px-1 opacity-80 hover:opacity-100"
        aria-label="Fermer le message"
      >
        ✕
      </button>
    </div>
  );
}
