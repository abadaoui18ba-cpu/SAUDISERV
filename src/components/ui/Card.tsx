import type { ReactNode } from 'react';

/** The prototype's card: surface, hairline border, rounded, 16 px inside. */
export function Card({
  id,
  title,
  titleId,
  actions,
  children,
  className,
}: {
  /** For a link to the card itself (#id) */
  id?: string;
  title?: ReactNode;
  /** Lets a table or form inside name itself after the card title. */
  titleId?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={title && titleId ? titleId : undefined}
      className={['flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4', className].filter(Boolean).join(' ')}
    >
      {title || actions ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {title ? (
            <h2 id={titleId} className="m-0 min-w-0 flex-1 text-[15px] font-bold">
              {title}
            </h2>
          ) : (
            <div className="flex-1" />
          )}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A table that runs to the card's edges and scrolls sideways on narrow screens. */
export function CardTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    // A scrolling region must be reachable by keyboard and named.
    <div role="region" aria-label={label} tabIndex={0} className="relative -mx-4 -mb-4 overflow-x-auto border-t border-line">
      {children}
    </div>
  );
}

/** Label and value rows (the prototype's `.dl`). */
export function DefinitionList({ items }: { items: { term: ReactNode; value: ReactNode; key?: string }[] }) {
  return (
    <dl className="m-0 flex flex-col">
      {items.map((item, i) => (
        <div key={item.key ?? i} className="flex justify-between gap-4 border-b border-line py-2 last:border-b-0">
          <dt className="text-muted">{item.term}</dt>
          <dd className="m-0 text-end font-semibold [font-variant-numeric:tabular-nums]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
