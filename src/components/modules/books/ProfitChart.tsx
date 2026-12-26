import { formatMoney, formatMonth, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { BooksT } from './text';

const shortMonth = (month: string, locale: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ar-SA-u-ca-gregory-nu-latn', { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));

/** On its column: whole riyals, compact from a thousand ("12.4K"). */
const capText = (halalas: number, locale: string) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ar-SA-u-nu-latn', { notation: Math.abs(halalas) >= 100_000 ? 'compact' : 'standard', maximumFractionDigits: Math.abs(halalas) >= 100_000 ? 1 : 0 }).format(halalas / 100);

const PLOT = 150;

/**
 * Profit month by month: one series, so one colour, with the month shown in full and those before it lighter, as the
 * dashboard's sales. A loss hangs under the line. Every column says its figure, so there is no axis; time runs left to
 * right in both languages, and the figures are in a table below.
 */
export function ProfitChart({ months, current, running, locale, t }: { months: readonly { month: string; sales: number; profit: number }[]; current: string; running: boolean; locale: string; t: BooksT }) {
  const top = Math.max(0, ...months.map((m) => m.profit)), bottom = Math.min(0, ...months.map((m) => m.profit)), whole = top - bottom || 1;
  const up = Math.round((top / whole) * PLOT), last = months.length - 1;
  const name = (m: string) => `${formatMonth(m, locale)}${m === current && running ? ` (${t('month.soFar')})` : ''}`;
  return (
    <figure className="m-0 flex flex-col gap-2">
      <ol role="group" aria-label={t('month.sixChart')} dir="ltr" className="m-0 flex list-none gap-1 p-0">
        {months.map((m, i) => {
          const height = Math.max(m.profit ? 2 : 0, Math.round((Math.abs(m.profit) / whole) * PLOT)), loss = m.profit < 0;
          return (
            <li key={m.month} className="group relative flex min-w-0 flex-1 flex-col items-center">
              <span role="img" tabIndex={0} aria-label={`${t('month.bar', { month: name(m.month), amount: isolate(signedMoney(m.profit, locale)) })} ${t('month.barSales', { amount: isolate(formatMoney(m.sales, locale)) })}`} className="absolute inset-0 rounded-sm outline-none focus-visible:bg-surface-2" />
              {/* Room for the figure on the highest column, and under the lowest. */}
              <span aria-hidden="true" className="pointer-events-none relative w-full" style={{ height: PLOT + (bottom < 0 ? 44 : 22) }}>
                <span className="absolute inset-x-0 h-px bg-line" style={{ top: 22 + up }} />
                <span
                  className={`absolute start-1/2 w-full max-w-6 -translate-x-1/2 ${loss ? 'rounded-b-[4px] bg-bad' : 'rounded-t-[4px] bg-brand'} ${m.month === current ? '' : 'opacity-55 group-hover:opacity-80'}`}
                  style={{ top: loss ? 23 + up : 22 + up - height, height }}
                />
                <span className="absolute inset-x-0 text-center text-[11px] leading-none whitespace-nowrap text-ink [font-variant-numeric:tabular-nums]" style={{ top: loss ? 23 + up + height + 5 : 22 + up - height - 15 }}>
                  {loss ? '−' : ''}<bdi>{capText(Math.abs(m.profit), locale)}</bdi>
                </span>
              </span>
              <span aria-hidden="true" className="pt-1 text-[11px] whitespace-nowrap text-muted"><bdi>{shortMonth(m.month, locale)}</bdi></span>
              <span aria-hidden="true" className={`pointer-events-none invisible absolute top-0 z-10 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface shadow group-hover:visible group-has-[:focus-visible]:visible ${i < 2 ? 'start-0' : i > last - 2 ? 'end-0' : 'start-1/2 -translate-x-1/2'}`}>
                <span dir="auto"><b className="font-semibold">{signedMoney(m.profit, locale)}</b> · {t('month.barSales', { amount: isolate(formatMoney(m.sales, locale)) })}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <details className="text-[13px]">
        <summary className="cursor-pointer font-semibold text-info">{t('month.table')}</summary>
        <table className="k-table mt-2 min-w-0">
          <thead>
            <tr><th scope="col">{t('month.columnMonth')}</th><th scope="col" className="n">{t('month.sales')}</th><th scope="col" className="n">{t('month.profit')}</th></tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}><th scope="row" className="font-normal">{name(m.month)}</th><td className="n">{formatMoney(m.sales, locale)}</td><td className={`n ${m.profit < 0 ? 'text-bad' : ''}`}>{m.profit < 0 ? signedMoney(m.profit, locale) : formatMoney(m.profit, locale)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
