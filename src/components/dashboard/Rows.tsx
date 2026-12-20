import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';

export type RowTone = 'bad' | 'late' | 'good' | 'info' | 'idle';

const DOT: Record<RowTone, string> = { bad: 'bg-bad', late: 'bg-tape', good: 'bg-good', info: 'bg-info', idle: 'bg-line' };

export interface Row {
  key: string;
  href: string;
  /** The coloured dot, named in `title` or `detail` too: the dot only repeats it */
  tone?: RowTone;
  /** Before the title, such as a fitting's time */
  lead?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** At the end, such as the promised day or the balance */
  end?: ReactNode;
}

/**
 * The prototype's `.list` of `.rowb` rows on the dashboard and the phone's home: each row opens
 * what it names, and the whole row is the link.
 */
export function Rows({ rows, label, empty }: { rows: Row[]; label?: string; empty: string }) {
  if (!rows.length) return <p className="m-0 text-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="-mx-1.5 m-0 flex list-none flex-col p-0">
      {rows.map((r) => (
        <li key={r.key} className="border-b border-line last:border-b-0">
          <Link href={r.href} prefetch={false} className="flex min-h-12 items-center gap-2.5 rounded-md px-1.5 py-2 text-ink no-underline hover:bg-surface-2">
            {r.tone ? <span aria-hidden="true" className={`size-2 flex-none rounded-full ${DOT[r.tone]}`} /> : null}
            {r.lead ? <span className="flex-none font-semibold [font-variant-numeric:tabular-nums]">{r.lead}</span> : null}
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-semibold">{r.title}</b>
              {r.detail ? <small className="text-[12.5px] text-muted">{r.detail}</small> : null}
            </span>
            {r.end ? <span className="flex-none text-[12.5px] whitespace-nowrap">{r.end}</span> : null}
            <Icon name="next" size={16} className="flex-none text-muted rtl:-scale-x-100" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
