import type { ReactNode } from 'react';
import { CellField } from '@/components/forms/CellField';

/** What a count asks for: each thing with what is written of it, and an empty field for what is there. */
export function CountRows({ heads, rows }: { heads: { name: string; written: string; counted: string }; rows: { key: string; name: ReactNode; written: string; field: string; label: string; /** What the page showed, sent back so that a change meanwhile is noticed */ shown: number }[] }) {
  const grid = 'grid grid-cols-[minmax(0,1fr)_auto_110px] items-center gap-x-4 gap-y-1';
  return (
    <div className="flex flex-col">
      <div aria-hidden="true" className={`${grid} border-b border-line pb-2 text-xs font-semibold text-muted`}>
        <span>{heads.name}</span>
        <span className="text-end">{heads.written}</span>
        <span>{heads.counted}</span>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map((r) => (
          <li key={r.key} className={`${grid} border-b border-line py-2.5 last:border-b-0`}>
            <span className="min-w-0 font-semibold">{r.name}</span>
            <span className="text-end [font-variant-numeric:tabular-nums]">
              <span className="sr-only">{heads.written} </span>
              {r.written}
            </span>
            <input type="hidden" name={`shown:${r.key}`} value={r.shown} />
            <CellField name={r.field} label={r.label} />
          </li>
        ))}
      </ul>
    </div>
  );
}
