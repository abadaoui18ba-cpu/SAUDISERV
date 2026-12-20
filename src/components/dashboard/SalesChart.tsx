import { getTranslations } from 'next-intl/server';
import { axisTicks } from '@/domain/dashboard';
import { formatDayMonth, formatMoney } from '@/i18n/format';

/** Riyals on the axis: in full under 10,000, compact from there ("20K", "20 ألف"). */
function tickText(riyals: number, top: number, locale: string): string {
  const compact = top >= 10_000;
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ar-SA-u-nu-latn', compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(riyals);
}

/**
 * Sales per week (the prototype's "Revenue, last 12 weeks"): one series, so one colour, with this
 * week in full and the weeks before it lighter. Time runs left to right in both languages, as in
 * the prototype. Each column names its week and amount on hover and on keyboard focus; the figures
 * are also in a table below, so nothing hides behind the pointer.
 */
export async function SalesChart({ weeks, locale }: { weeks: { start: string; amount: number }[]; locale: string }) {
  const t = await getTranslations('dashboard.sales');
  const top = Math.max(...weeks.map((w) => w.amount / 100), 0);
  const ticks = axisTicks(top);
  const max = ticks[ticks.length - 1] ?? 0;
  const last = weeks.length - 1;
  const weekName = (i: number) => (i === last ? t('thisWeek') : t('week', { date: formatDayMonth(weeks[i]?.start ?? '', locale) }));
  if (max <= 0) return <p className="m-0 text-muted">{t('none')}</p>;

  return (
    <figure className="m-0 flex flex-col gap-2">
      <div role="group" aria-label={t('chart')} dir="ltr" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {/* the axis: round riyals, recessive; as wide as its longest label */}
        <div aria-hidden="true" className="relative h-44 min-w-6 text-[11px] leading-none text-muted [font-variant-numeric:tabular-nums]">
          <span className="invisible block h-0 overflow-hidden whitespace-nowrap">{tickText(max, max, locale)}</span>
          {ticks.map((tick) => (
            <span key={tick} className="absolute end-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(tick / max) * 100}%` }}>
              {/* Arabic reads in its own direction inside the chart's left to right. */}
              <bdi>{tickText(tick, max, locale)}</bdi>
            </span>
          ))}
        </div>
        <div className="relative h-44 border-b border-line">
          {ticks.slice(1).map((tick) => (
            <span key={tick} aria-hidden="true" className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(tick / max) * 100}%` }} />
          ))}
          <ol className="absolute inset-0 m-0 flex list-none items-end gap-0.5 p-0">
            {weeks.map((w, i) => {
              const label = t('bar', { week: weekName(i), amount: formatMoney(w.amount, locale) });
              const share = Math.max(0, w.amount / 100 / max) * 100;
              return (
                <li key={w.start} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
                  {/* The hit area is the whole column, not only the bar. */}
                  <span role="img" aria-label={label} tabIndex={0} className="absolute inset-0 rounded-sm outline-none focus-visible:bg-surface-2" />
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none relative w-full max-w-6 rounded-t-[4px] bg-brand ${i === last ? '' : 'opacity-55 group-hover:opacity-80'}`}
                    style={{ height: `${share}%`, minHeight: w.amount > 0 ? 2 : 0 }}
                  />
                  {/* Placed in the chart's direction; the words inside take their own. */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none invisible absolute z-10 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface shadow group-hover:visible group-has-[:focus-visible]:visible ${i < 3 ? 'start-0' : i > last - 3 ? 'end-0' : 'start-1/2 -translate-x-1/2'}`}
                    style={{ bottom: `calc(${share}% + 6px)` }}
                  >
                    <span dir="auto">
                      <b className="font-semibold">{formatMoney(w.amount, locale)}</b> · {weekName(i)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        {/* every other week named on a wide screen, every fourth on a phone; this week always, kept inside the chart's end */}
        <ol aria-hidden="true" className="m-0 flex h-5 list-none gap-0.5 p-0 pt-1">
          {weeks.map((w, i) => (
            <li
              key={w.start}
              className={`relative min-w-0 flex-1 text-[10.5px] whitespace-nowrap text-muted ${(last - i) % 2 ? 'invisible' : (last - i) % 4 ? 'max-wide:invisible' : ''}`}
            >
              <span className={`absolute ${i === last ? 'end-0' : 'start-1/2 -translate-x-1/2'}`}>
                <bdi>{i === last ? t('thisWeek') : formatDayMonth(w.start, locale)}</bdi>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer font-semibold text-info">{t('table')}</summary>
        {/* Two columns fit a phone: no need for the wide tables' minimum width. */}
        <table className="k-table mt-2 min-w-0">
          <thead>
            <tr>
              <th scope="col">{t('columns.week')}</th>
              <th scope="col" className="n">
                {t('columns.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={w.start}>
                <th scope="row" className="font-normal">
                  {weekName(i)}
                </th>
                <td className="n">{formatMoney(w.amount, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
