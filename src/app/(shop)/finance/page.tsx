import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { CashCloseForm } from '@/components/finance/CashCloseForm';
import { relDay, STATE_TONE } from '@/components/orders/text';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { buttonClass } from '@/components/ui/Button';
import { Card, CardTable, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { riyadhTime } from '@/domain/calendar';
import { maskedMobile } from '@/domain/customer';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatDay, formatMoney, formatTime, signedMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { openBalances, ORDER_LIST_LIMIT, type BranchOption, type OrderListItem } from '@/server/orders';
import { cashDrawer, type CashCloseRow, type CashDrawer } from '@/server/payments';
import { requireSection, type Viewer } from '@/server/viewer';
import { closeDayAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('finance') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');
type T = Awaited<ReturnType<typeof getTranslations<'finance'>>>;
type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

const TABS = ['balances', 'cash'] as const;
type Tab = (typeof TABS)[number];

/** A tab of this page, for a branch; the defaults stay out of the address. */
function tabHref(tab: Tab, branch: string): string {
  const params = new URLSearchParams();
  if (tab !== 'balances') params.set('tab', tab);
  if (branch) params.set('branch', branch);
  const search = params.toString();
  return `/finance${search ? `?${search}` : ''}`;
}

/**
 * The prototype's finance view, for what release 1 keeps (brief section 11 leaves out expenses,
 * the ageing of what is owed, payroll and outside workshops): the balances still to collect, and
 * each showroom's daily cash close. Only the owner opens it.
 */
export default async function FinancePage({ searchParams }: { searchParams: Promise<{ tab?: Param; branch?: Param; done?: Param }> }) {
  const viewer = await requireSection('finance');
  const search = await searchParams;
  const asked = one(search.tab);
  const tab: Tab = TABS.find((x) => x === asked) ?? 'balances';
  const branch = one(search.branch);
  const [locale, t, to, ts] = await Promise.all([getLocale(), getTranslations('finance'), getTranslations('orders'), getTranslations('nav.sections')]);

  return (
    <>
      <PageHeader title={ts('finance')} subtitle={t('lead')} />
      <div className="flex flex-wrap items-center gap-2.5">
        <SegLinks label={t('tabs.label')} items={TABS.map((x) => ({ key: x, href: tabHref(x, branch), current: x === tab, label: t(`tabs.${x}`) }))} />
      </div>
      {tab === 'cash' ? (
        <CashClose viewer={viewer} branch={branch} done={one(search.done) === 'closed'} locale={locale} t={t} to={to} />
      ) : (
        <Balances viewer={viewer} branch={branch} locale={locale} t={t} to={to} />
      )}
    </>
  );
}

/** The showroom a tab is for, kept in the address (a GET form that works without JavaScript). */
function BranchSwitch({ tab, branches, value, all, locale, t }: { tab: Tab; branches: BranchOption[]; value: string; all: boolean; locale: string; t: T }) {
  if (branches.length < 2) return null;
  const options = branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }));
  return (
    <form action="/finance" method="get" className="flex flex-wrap items-center gap-2.5">
      {tab !== 'balances' ? <input type="hidden" name="tab" value={tab} /> : null}
      <AutoSelect name="branch" label={t('branch')} value={value} options={all ? [{ value: '', label: t('branchAll') }, ...options] : options} />
      <noscript>
        <button type="submit" className={buttonClass('secondary')}>
          {t('show')}
        </button>
      </noscript>
    </form>
  );
}

/* ---------- balances ---------- */

async function Balances({ viewer, branch, locale, t, to }: { viewer: Viewer; branch: string; locale: string; t: T; to: OrdersT }) {
  const data = await openBalances(viewer, branch || null);
  const value = data.branches.some((b) => b.id === branch) ? branch : '';
  return (
    <>
      <BranchSwitch tab="balances" branches={data.branches} value={value} all locale={locale} t={t} />
      <KpiList label={t('balances.label')}>
        <Kpi label={t('balances.owed')} value={formatMoney(data.owed.amount, locale)} sub={t('balances.orders', { count: data.owed.count })} tone={data.owed.amount > 0 ? 'late' : undefined} />
        <Kpi label={t('balances.due')} value={formatMoney(data.due.amount, locale)} sub={t('balances.orders', { count: data.due.count })} />
      </KpiList>
      {data.items.length ? (
        <>
          <Card title={t('balances.title')} titleId="balances-title" className="max-wide:hidden">
            <CardTable label={t('balances.title')}>
              <table className="k-table" aria-labelledby="balances-title">
                <thead>
                  <tr>
                    <th scope="col">{t('balances.columns.order')}</th>
                    <th scope="col">{t('balances.columns.customer')}</th>
                    <th scope="col">{t('balances.columns.state')}</th>
                    <th scope="col">{t('balances.columns.promised')}</th>
                    <th scope="col" className="n">
                      {t('balances.columns.total')}
                    </th>
                    <th scope="col" className="n">
                      {t('balances.columns.paid')}
                    </th>
                    <th scope="col" className="n">
                      {t('balances.columns.balance')}
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t('balances.record')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((o) => (
                    <tr key={o.id}>
                      <th scope="row" className="whitespace-nowrap">
                        <Link href={`/orders/${o.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                          {orderNumber(o.number)}
                        </Link>
                      </th>
                      <td className="max-w-[240px]">
                        <Who order={o} />
                      </td>
                      <td>
                        <StateChip order={o} t={t} to={to} />
                      </td>
                      <td className={`whitespace-nowrap ${o.state === 'late' ? 'font-semibold text-bad' : ''}`}>{relDay(to, o.promisedOn, data.today, locale)}</td>
                      <td className="n whitespace-nowrap">{formatMoney(o.total, locale)}</td>
                      <td className="n whitespace-nowrap">{formatMoney(o.paid, locale)}</td>
                      <td className="n font-semibold whitespace-nowrap text-late">{formatMoney(o.balance, locale)}</td>
                      <td className="whitespace-nowrap">
                        <RecordLink order={o} t={t} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardTable>
          </Card>
          <section aria-labelledby="balances-list" className="flex flex-col gap-2 wide:hidden">
            <h2 id="balances-list" className="m-0 text-[15px] font-bold">
              {t('balances.title')}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.items.map((o) => (
                <li key={o.id} className="flex flex-col gap-1.5 rounded-card border border-line bg-surface p-3">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/orders/${o.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                      {orderNumber(o.number)}
                    </Link>
                    <StateChip order={o} t={t} to={to} />
                    <span className="flex-1" />
                    <span className={`text-[12.5px] whitespace-nowrap ${o.state === 'late' ? 'font-semibold text-bad' : 'text-muted'}`}>
                      {relDay(to, o.promisedOn, data.today, locale)}
                    </span>
                  </span>
                  <Who order={o} />
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[12.5px] text-muted [font-variant-numeric:tabular-nums]">
                    <span>
                      {t('balances.columns.total')} {formatMoney(o.total, locale)} · {t('balances.columns.paid')} {formatMoney(o.paid, locale)} ·{' '}
                      <b className="text-late">
                        {t('balances.columns.balance')} {formatMoney(o.balance, locale)}
                      </b>
                    </span>
                    <RecordLink order={o} t={t} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {data.more ? <p className="m-0 text-[12.5px] text-muted">{t('balances.more', { count: ORDER_LIST_LIMIT })}</p> : null}
        </>
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('balances.none')}</p>
        </Card>
      )}
    </>
  );
}

/** Handed over and still owed (decision 1), or where the order stands. */
function StateChip({ order, t, to }: { order: OrderListItem; t: T; to: OrdersT }) {
  return order.state === 'delivered' ? <Chip tone="late">{t('balances.owedChip')}</Chip> : <Chip tone={STATE_TONE[order.state]}>{to(`states.${order.state}`)}</Chip>;
}

/** The order's payment form, with the balance filled in and the method to choose. */
function RecordLink({ order, t }: { order: OrderListItem; t: T }) {
  return (
    <Link href={`/orders/${order.number}?tab=payments#record-payment`} prefetch={false} className={buttonClass('secondary', 'sm')}>
      {t('balances.record')}
    </Link>
  );
}

/** The customer's name, and under it the person it is for or the masked number. */
function Who({ order }: { order: OrderListItem }) {
  const under = order.profileName ? <bdi>{order.profileName}</bdi> : order.mobileTail ? <bdi dir="ltr">{maskedMobile(order.mobileTail)}</bdi> : null;
  return (
    <span className="flex min-w-0 flex-col">
      <b className="truncate font-semibold">
        <bdi>{order.customerName}</bdi>
      </b>
      {under ? <small className="truncate text-[12.5px] text-muted">{under}</small> : null}
    </span>
  );
}

/* ---------- cash close ---------- */

async function CashClose({ viewer, branch, done, locale, t, to }: { viewer: Viewer; branch: string; done: boolean; locale: string; t: T; to: OrdersT }) {
  const drawer = await cashDrawer(viewer, branch || null);
  if (!drawer.branch) {
    return (
      <Card>
        <p className="m-0 text-muted">{t('cash.noShowroom')}</p>
      </Card>
    );
  }
  const { last } = drawer;
  return (
    <>
      <BranchSwitch tab="cash" branches={drawer.branches} value={drawer.branch.id} all={false} locale={locale} t={t} />
      {done && last ? (
        <Note tone={last.difference === 0 ? 'good' : 'late'} icon={last.difference === 0 ? 'check' : 'alert'}>
          <span role="status">{last.difference === 0 ? t('cash.done') : t('cash.doneDifference', { amount: signedMoney(last.difference, locale) })}</span>
        </Note>
      ) : null}
      <div className="grid items-start gap-3 wide:grid-cols-2">
        <Card title={t('cash.byMethod')} titleId="by-method">
          <p className="m-0 -mt-2 text-[12.5px] text-muted">{last ? t('cash.since', { date: formatDateTime(last.at, locale) }) : t('cash.sinceStart')}</p>
          <ByMethod drawer={drawer} locale={locale} t={t} />
        </Card>
        <Card title={t('cash.count')} titleId="count">
          {drawer.closedToday && last ? (
            <p className="m-0 text-muted">
              {t('cash.closedToday', { time: formatTime(riyadhTime(last.at), locale), name: localName(locale, last.staffNameAr, last.staffNameEn) })}
            </p>
          ) : (
            <CashCloseForm action={closeDayAction.bind(null, drawer.branch.id, drawer.cash)} cash={drawer.cash} opening={last ? last.kept : null} kept={drawer.openingFloat} />
          )}
        </Card>
      </div>
      <Payments drawer={drawer} locale={locale} t={t} to={to} />
      <History closes={drawer.history} locale={locale} t={t} />
    </>
  );
}

/**
 * The float, the money taken by method, and the cash that should be in the drawer. Before a
 * showroom's first close the float isn't known: the close asks for it.
 */
function ByMethod({ drawer, locale, t }: { drawer: CashDrawer; locale: string; t: T }) {
  const { totals } = drawer;
  const first = drawer.last === null;
  const items = [
    ...(first ? [] : [{ key: 'opening', term: t('cash.opening'), value: formatMoney(drawer.openingFloat, locale) }]),
    { key: 'cashIn', term: t('cash.cashIn'), value: formatMoney(totals.cashIn, locale) },
    ...(totals.cashOut ? [{ key: 'cashOut', term: t('cash.cashOut'), value: formatMoney(-totals.cashOut, locale) }] : []),
    { key: 'mada', term: t('cash.mada'), value: formatMoney(totals.mada, locale) },
    { key: 'bank', term: t('cash.bank'), value: formatMoney(totals.bank, locale) },
    {
      key: 'expected',
      term: <b className="text-ink">{first ? t('cash.cashNet') : t('cash.expected')}</b>,
      value: <span className="text-base">{formatMoney(first ? drawer.cash : drawer.expected, locale)}</span>,
    },
  ];
  return <DefinitionList items={items} />;
}

function Payments({ drawer, locale, t, to }: { drawer: CashDrawer; locale: string; t: T; to: OrdersT }) {
  return (
    <Card title={t('cash.payments')} titleId="drawer-payments">
      {drawer.payments.length ? (
        <CardTable label={t('cash.payments')}>
          <table className="k-table" aria-labelledby="drawer-payments">
            <thead>
              <tr>
                <th scope="col">{t('cash.columns.at')}</th>
                <th scope="col">{t('cash.columns.order')}</th>
                <th scope="col">{t('cash.columns.customer')}</th>
                <th scope="col">{t('cash.columns.kind')}</th>
                <th scope="col">{t('cash.columns.method')}</th>
                <th scope="col">{t('cash.columns.by')}</th>
                <th scope="col" className="n">
                  {t('cash.columns.amount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {drawer.payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{formatDateTime(p.at, locale)}</td>
                  <th scope="row" className="whitespace-nowrap">
                    <Link href={`/orders/${p.orderNumber}?tab=payments`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                      {orderNumber(p.orderNumber)}
                    </Link>
                  </th>
                  <td>
                    <bdi>{p.customerName}</bdi>
                  </td>
                  <td>{to(`page.payments.kinds.${p.kind}`)}</td>
                  <td className="whitespace-nowrap">{to(`methods.${p.method}`)}</td>
                  <td>
                    <bdi>{localName(locale, p.staffNameAr, p.staffNameEn)}</bdi>
                  </td>
                  <td className={`n whitespace-nowrap ${p.amount < 0 ? 'text-bad' : ''}`}>{formatMoney(p.amount, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardTable>
      ) : (
        <p className="m-0 text-muted">{t('cash.paymentsNone')}</p>
      )}
    </Card>
  );
}

/** The closes before, newest first: what was expected and counted, the difference and why. */
function History({ closes, locale, t }: { closes: CashCloseRow[]; locale: string; t: T }) {
  return (
    <Card title={t('cash.history')} titleId="close-history">
      {closes.length ? (
        <CardTable label={t('cash.history')}>
          <table className="k-table" aria-labelledby="close-history">
            <thead>
              <tr>
                <th scope="col">{t('cash.columns.day')}</th>
                <th scope="col">{t('cash.columns.closedBy')}</th>
                <th scope="col" className="n">
                  {t('cash.columns.expected')}
                </th>
                <th scope="col" className="n">
                  {t('cash.columns.counted')}
                </th>
                <th scope="col" className="n">
                  {t('cash.columns.difference')}
                </th>
                <th scope="col" className="n">
                  {t('cash.columns.kept')}
                </th>
                <th scope="col">{t('cash.columns.reason')}</th>
              </tr>
            </thead>
            <tbody>
              {closes.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="whitespace-nowrap">
                    {formatDay(c.day, locale)}
                  </th>
                  <td className="whitespace-nowrap">
                    <bdi>{localName(locale, c.staffNameAr, c.staffNameEn)}</bdi>
                    <small className="block text-[12.5px] text-muted">{formatTime(riyadhTime(c.at), locale)}</small>
                  </td>
                  <td className="n whitespace-nowrap">{formatMoney(c.expected, locale)}</td>
                  <td className="n whitespace-nowrap">{formatMoney(c.counted, locale)}</td>
                  <td className={`n whitespace-nowrap ${c.difference === 0 ? 'text-good' : 'font-semibold text-bad'}`}>{c.difference === 0 ? '0' : signedMoney(c.difference, locale)}</td>
                  <td className="n whitespace-nowrap">{formatMoney(c.kept, locale)}</td>
                  <td className="min-w-[160px]">{c.reason ? <bdi>{c.reason}</bdi> : <span className="text-muted">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardTable>
      ) : (
        <p className="m-0 text-muted">{t('cash.historyNone')}</p>
      )}
    </Card>
  );
}
