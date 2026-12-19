import Link from 'next/link';
import type { ReactNode } from 'react';

/** The prototype's segmented control as links, with the current one given (for choices kept in the address). */
export function SegLinks({ label, items }: { label: string; items: { href: string; label: ReactNode; current: boolean; key: string }[] }) {
  return (
    <nav aria-label={label} className="min-w-0">
      <ul className="m-0 inline-flex max-w-full list-none flex-wrap gap-0.5 rounded-[22px] bg-idle-bg p-[3px]">
        {items.map((item) => (
          <li key={item.key} className="min-w-0">
            <Link
              href={item.href}
              aria-current={item.current ? 'page' : undefined}
              scroll={false}
              className="inline-flex min-h-[34px] max-w-full items-center gap-1.5 rounded-full px-3 font-semibold text-muted no-underline hover:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
