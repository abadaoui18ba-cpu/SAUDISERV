import type { ReactNode } from 'react';

export interface Column {
  key: string;
  head: string;
  /** A figure, at the end of its cell */
  n?: boolean;
}

export interface Row {
  key: string;
  /** What the row is about: its first column, and the head of its card on a phone */
  name: ReactNode;
  cells: ReactNode[];
  /** Where it stands: the last column, and beside the name on a phone */
  chip?: ReactNode;
  action?: ReactNode;
  /** Two lines that say it all on a phone, for a long list: in place of its card */
  brief?: ReactNode;
}

/** The stock's lists: a table on a computer, a card a row on a phone, which a wide table would make scroll. */
export function Rows({ label, columns, rows, fit = false }: { label: string; /** The row's name, its cells, then the chip's column when the rows have one */ columns: Column[]; rows: Row[]; /** Beside other cards, in less than the page's width */ fit?: boolean }) {
  const chips = rows.some((r) => r.chip);
  const actions = rows.some((r) => r.action);
  const brief = rows.some((r) => r.brief);
  const cells = columns.slice(1, chips ? -1 : undefined);
  return (
    <>
      <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-card border border-line bg-surface max-wide:hidden">
        <table className={fit ? 'k-table min-w-0!' : 'k-table'}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={c.n ? 'n' : undefined}>
                  {c.head}
                </th>
              ))}
              {actions ? <td /> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.name}</th>
                {cells.map((c, i) => (
                  <td key={c.key} className={c.n ? 'n whitespace-nowrap' : undefined}>
                    {r.cells[i]}
                  </td>
                ))}
                {chips ? <td>{r.chip}</td> : null}
                {actions ? <td className="n">{r.action}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={label} className={`m-0 list-none wide:hidden ${brief ? 'rounded-card border border-line bg-surface px-4 py-0' : 'flex flex-col gap-2 p-0'}`}>
        {rows.map((r) =>
          r.brief ? (
            <li key={r.key} className="border-b border-line py-3 last:border-b-0">
              {r.brief}
            </li>
          ) : (
            <li key={r.key} className="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 font-semibold">{r.name}</div>
                {r.chip}
              </div>
              <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2">
                {cells.map((c, i) =>
                  r.cells[i] ? (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-xs text-muted">{c.head}</dt>
                      <dd className="m-0 [font-variant-numeric:tabular-nums]">{r.cells[i]}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
              {r.action ? <div className="flex flex-wrap gap-2">{r.action}</div> : null}
            </li>
          ),
        )}
      </ul>
    </>
  );
}
