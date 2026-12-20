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

/** One figure with what it counts (the prototype's `.kpi`): a dot and the sewn edge take its tone. */
export function Kpi({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: KpiTone }) {
  const key = tone ?? 'none';
  return (
    <div
      data-tone={tone}
      className={`k-sewn flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-card border border-line bg-surface px-[18px] py-4 before:absolute before:end-[18px] before:top-4 before:size-2 before:rounded-full ${DOT[key]}`}
    >
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className={`m-0 text-[26px] leading-tight font-semibold [overflow-wrap:anywhere] [font-variant-numeric:tabular-nums] ${VALUE[key]}`}>{value}</dd>
      {sub ? <dd className="m-0 text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}
