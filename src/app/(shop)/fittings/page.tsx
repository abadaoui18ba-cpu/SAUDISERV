import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ButtonForm } from '@/components/orders/OrderChanges';
import { itemsLine, relDay } from '@/components/orders/text';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { DEFAULT_FITTING_TIME, orderNumber } from '@/domain/order';
import { can } from '@/domain/roles';
import { formatDay, formatDayMonth, formatTime, formatWeekday } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { fittingsWeek, type FittingCard, type WithoutFitting } from '@/server/orders';
import { requireSection } from '@/server/viewer';
import { bookOfferedFittingAction, closeFittingAction } from '../orders/actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('fittings'))('title') };
}

type T = Awaited<ReturnType<typeof getTranslations<'fittings'>>>;
type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

/**
 * Fittings for the next seven days, one column a day (the prototype's week), and the orders in
 * production that have none yet. Reminders to the customer come with messages (M7).
 */
export default async function FittingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireSection('fittings');
  const [query, locale, t, to] = await Promise.all([searchParams, getLocale(), getTranslations('fittings'), getTranslations('orders')]);
  const asked = typeof query.branch === 'string' ? query.branch : '';
  const week = await fittingsWeek(viewer, asked || null);
  const branch = week.branches.some((b) => b.id === asked) ? asked : '';
  const books = can(viewer.role, 'takeOrders');

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          week.branches.length > 1 ? (
            <form action="/fittings" method="get" className="flex flex-wrap items-center gap-2">
              <AutoSelect
                name="branch"
                label={to('branch.label')}
                value={branch}
                options={[{ value: '', label: to('branch.all') }, ...week.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]}
              />
              <button type="submit" className={buttonClass('secondary', 'sm')}>
                {to('apply')}
              </button>
            </form>
          ) : null
        }
      />
      {week.missed.length ? (
        <section aria-labelledby="missed" className="flex flex-col gap-2 rounded-card border border-line bg-late-bg p-3">
          <h2 id="missed" className="m-0 text-sm font-bold">
            {t('missed.title')}
          </h2>
          {books ? <p className="m-0 text-[12.5px]">{t('missed.lead')}</p> : null}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-2">
            {week.missed.map((f) => (
              <Fitting key={f.orderId} fitting={f} day={riyadhDay(f.at)} books={books} locale={locale} t={t} to={to} />
            ))}
          </div>
        </section>
      ) : null}
      <section aria-label={t('week')} className="grid grid-cols-1 gap-2.5 wide:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
        {week.days.map((d, n) => (
          <section
            key={d.day}
            aria-labelledby={`day-${d.day}`}
            className={`flex min-w-0 flex-col gap-2 rounded-card border bg-surface-2 p-2 wide:min-h-40 ${n === 0 ? 'border-tape shadow-[inset_0_3px_0_var(--tape)]' : 'border-line'}`}
          >
            <header className="flex flex-wrap items-baseline justify-between gap-x-2 px-1.5 py-1">
              <h2 id={`day-${d.day}`} className="m-0 text-sm font-bold">
                {n < 2 ? relDay(to, d.day, week.today, locale) : formatWeekday(d.day, locale)}
              </h2>
              <span className="text-xs text-muted">{formatDayMonth(d.day, locale)}</span>
            </header>
            {d.fittings.length ? (
              d.fittings.map((f) => <Fitting key={f.orderId} fitting={f} books={books} locale={locale} t={t} to={to} />)
            ) : (
              <p className="m-0 px-1.5 pb-1 text-[12.5px] text-muted">{d.working ? t('free') : t('dayOff')}</p>
            )}
          </section>
        ))}
      </section>
      <Card title={t('without.title')} titleId="without">
        {week.without.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {week.without.map((o) => (
              <Without key={o.orderId} order={o} today={week.today} books={books} locale={locale} t={t} to={to} />
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{t('without.none')}</p>
        )}
      </Card>
    </>
  );
}

/** A fitting in its day (the prototype's `.fc`): time, who, what, the stage, open and mark done. One that has passed says its day. */
function Fitting({ fitting: f, day, books, locale, t, to }: { fitting: FittingCard; day?: string; books: boolean; locale: string; t: T; to: OrdersT }) {
  const done = f.status === 'done';
  return (
    <article className={`flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface p-2.5 shadow-[0_1px_2px_rgba(0,0,0,.05)] ${done ? 'opacity-60' : ''}`}>
      <b className="[font-variant-numeric:tabular-nums]">
        {day ? `${formatDay(day, locale)} · ` : null}
        {formatTime(f.time, locale)}
      </b>
      <b className="min-w-0 truncate">
        <bdi>{f.customerName}</bdi>
        {f.profileName ? (
          <>
            {' · '}
            <bdi>{f.profileName}</bdi>
          </>
        ) : null}
      </b>
      <small className="text-xs text-muted">
        <bdi dir="ltr">{orderNumber(f.number)}</bdi> · {itemsLine(to, f.items, locale)}
      </small>
      <small className="text-xs text-muted">{t('stage', { stage: to(`stages.${f.stage}`) })}</small>
      <div className="mt-1 flex flex-wrap items-start gap-1.5">
        <ButtonLink href={`/orders/${f.number}`} size="sm" variant="secondary">
          {t('open')}
        </ButtonLink>
        {done ? (
          <span className="inline-flex min-h-8 items-center text-[12.5px] font-semibold text-good">{t('done')}</span>
        ) : books ? (
          <ButtonForm action={closeFittingAction.bind(null, f.orderId, 'done')} label={t('markDone')} small />
        ) : null}
      </div>
    </article>
  );
}

/** An order in production with no fitting, and the button that books the next working day at 5 pm. */
function Without({ order: o, today, books, locale, t, to }: { order: WithoutFitting; today: string; books: boolean; locale: string; t: T; to: OrdersT }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 last:border-b-0">
      <span className="flex min-w-0 flex-[1_1_240px] flex-col">
        <b className="min-w-0">
          <Link href={`/orders/${o.number}`} className="text-info underline underline-offset-[3px]">
            <bdi dir="ltr">{orderNumber(o.number)}</bdi>
          </Link>
          {' · '}
          <bdi>{o.customerName}</bdi>
          {o.profileName ? (
            <>
              {' · '}
              <bdi>{o.profileName}</bdi>
            </>
          ) : null}
        </b>
        <small className="text-[12.5px] text-muted">
          {itemsLine(to, o.items, locale)} · {to(`stages.${o.stage}`)} · {t('without.due', { date: relDay(to, o.promisedOn, today, locale) })}
        </small>
      </span>
      {books ? (
        o.bookOn ? (
          <ButtonForm
            action={bookOfferedFittingAction.bind(null, o.orderId, o.bookOn)}
            label={t('without.book', { day: relDay(to, o.bookOn, today, locale), time: formatTime(DEFAULT_FITTING_TIME, locale) })}
            small
          />
        ) : (
          <small className="max-w-[300px] text-[12.5px] text-late">{t('without.tooLate')}</small>
        )
      ) : null}
    </li>
  );
}
