import Link from 'next/link';
import type { ReactNode } from 'react';

export type KpiTone = 'bad' | 'late' | 'good';

const DOT: Record<KpiTone | 'none', string> = { bad: 'before:bg-bad', late: 'before:bg-tape', good: 'before:bg-good', none: 'before:bg-line' };
const VALUE: Record<KpiTone | 'none', string> = { bad: 'text-bad', late: 'text-late', good: '', none: '' };

/** A row of figures (the prototype's `.kpis`). Wide figures, such as amounts of money, each take a whole row on a phone. */
export function KpiList({ label, wide = false, children }: { label?: string; wide?: boolean; children: ReactNode }) {
  return (
    <dl aria-label={label} className={`m-0 grid gap-3 ${wide ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]' : 'grid-cols-[repeat(auto-fit,minmax(170px,1fr))]'}`}>
      {children}
    </dl>
  );
}

/**
 * One figure with what it counts (the prototype's `.kpi`): a dot and the sewn edge take its tone.
 * With `href` the whole tile opens what it counts, as the prototype's do.
 */
export function Kpi({ label, value, sub, tone, href }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: KpiTone; href?: string }) {
  const key = tone ?? 'none';
  return (
    <div
      data-tone={tone}
      className={`k-sewn flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-card border border-line bg-surface px-[18px] py-4 before:absolute before:end-[18px] before:top-4 before:size-2 before:rounded-full ${DOT[key]} ${href ? 'has-[a:hover]:border-ink has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ink' : ''}`}
    >
      <dt className="text-xs font-semibold text-muted">
        {href ? (
          // The link covers the tile; its name is what the figure counts.
          <Link href={href} prefetch={false} className="text-inherit no-underline outline-none after:absolute after:inset-0 after:content-['']">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      {/* Proportional figures: a standalone number looks loose with equal-width digits. */}
      <dd className={`m-0 text-[26px] leading-tight font-semibold [overflow-wrap:anywhere] ${VALUE[key]}`}>{value}</dd>
      {sub ? <dd className="m-0 text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}
