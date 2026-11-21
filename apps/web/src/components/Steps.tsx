/** Où en est le parcours : trouver, vérifier, estimer. */
export function Steps({ current, progress = 0 }: { current: 0 | 1 | 2; progress?: number }) {
  const steps = ["Trouver", "Vérifier", "Estimer"];
  return (
    <ol aria-label="Étapes" className="flex gap-2 text-[13px] leading-[19px] font-bold">
      {steps.map((s, i) => {
        const done = i < current;
        const now = i === current;
        const fill = done ? 100 : now ? Math.max(progress, 0) : 0;
        return (
          <li
            key={s}
            aria-current={now ? "step" : undefined}
            className={`flex flex-1 flex-col gap-1.5 ${done ? "text-accent" : now ? "text-ink" : "font-semibold text-ink-muted"}`}
          >
            <span aria-hidden className="h-1 overflow-hidden rounded-pill bg-line">
              <span
                className={`block h-full ${done ? "bg-accent" : "bg-brand"}`}
                style={{ width: `${now && progress === 0 ? 100 : fill}%` }}
              />
            </span>
            {s}
            {done && <span className="sr-only"> (fait)</span>}
          </li>
        );
      })}
    </ol>
  );
}
