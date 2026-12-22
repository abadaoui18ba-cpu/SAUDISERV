import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { CashCloseForm } from '@/components/finance/CashCloseForm';
import { relDay, STATE_TONE } from '@/components/orders/text';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { buttonClass } from '@/components/ui/Button';
import { Card, CardTable, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { riyadhTime } from '@/domain/calendar';
import { maskedMobile } from '@/domain/customer';
import { orderNumber } from '@/domain/order';
import { formatDate, formatDateTime, formatDay, formatMoney, formatMonth, formatTime, signedMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { invoiceMonth, type InvoiceListRow } from '@/server/invoices';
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

const TABS = ['invoices', 'balances', 'cash'] as const;
type Tab = (typeof TABS)[number];

/** A tab of this page, for a branch; the defaults stay out of the address. */
function tabHref(tab: Tab, branch: string): string {
  const params = new URLSearchParams();
  if (tab !== 'invoices') params.set('tab', tab);
  if (branch && tab !== 'invoices') params.set('branch', branch);
  const search = params.toString();
  return `/finance${search ? `?${search}` : ''}`;
}

/**
 * The prototype's finance view, for what release 1 keeps (brief section 11 leaves out expenses,
 * the ageing of what is owed, payroll and outside workshops): the month's tax invoices, the
 * balances still to collect, and each showroom's daily cash close. Only the owner opens it.
 */
export default async function FinancePage({ searchParams }: { searchParams: Promise<{ tab?: Param; branch?: Param; done?: Param; month?: Param }> }) {
  const viewer = await requireSection('finance');
  const search = await searchParams;
  const asked = one(search.tab);
  const tab: Tab = TABS.find((x) => x === asked) ?? 'invoices';
  const branch = one(search.branch);
  const [locale, t, to, ts] = await Promise.all([getLocale(), getTranslations('finance'), getTranslations('orders'), getTranslations('nav.sections')]);

  return (
    <>
      <PageHeader title={ts('finance')} subtitle={t('lead')} />
      <div className="flex flex-wrap items-center gap-2.5">
        <SegLinks label={t('tabs.label')} items={TABS.map((x) => ({ key: x, href: tabHref(x, branch), current: x === tab, label: t(`tabs.${x}`) }))} />
      </div>
      {tab === 'invoices' ? <Invoices viewer={viewer} month={one(search.month)} locale={locale} t={t} /> : null}
      {tab === 'balances' ? <Balances viewer={viewer} branch={branch} locale={locale} t={t} to={to} /> : null}
      {tab === 'cash' ? <CashClose viewer={viewer} branch={branch} done={one(search.done) === 'closed'} locale={locale} t={t} to={to} /> : null}
    </>
  );
}

/** The showroom a tab is for, kept in the address (a GET form that works without JavaScript). */
function BranchSwitch({ tab, branches, value, all, locale, t }: { tab: Tab; branches: BranchOption[]; value: string; all: boolean; locale: string; t: T }) {
  if (branches.length < 2) return null;
  const options = branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }));
  return (
    <form action="/finance" method="get" className="flex flex-wrap items-center gap-2.5">
      <input type="hidden" name="tab" value={tab} />
      <AutoSelect name="branch" label={t('branch')} value={value} options={all ? [{ value: '', label: t('branchAll') }, ...options] : options} />
      <noscript>
        <button type="submit" className={buttonClass('secondary')}>
          {t('show')}
        </button>
      </noscript>
    </form>
  );
}

/* ---------- invoices ---------- */

type InvoiceState = 'paid' | 'partPaid' | 'unpaid' | 'cancelled' | 'credit';

function invoiceState(row: InvoiceListRow): InvoiceState {
  if (row.type === 'credit_note') return 'credit';
  if (row.creditedBy) return 'cancelled';
  const paid = row.paid ?? 0;
  return paid >= row.total ? 'paid' : paid > 0 ? 'partPaid' : 'unpaid';
}

const INVOICE_TONE = { paid: 'good', partPaid: 'late', unpaid: 'bad', cancelled: 'idle', credit: 'info' } as const;

function InvoiceStateChip({ row, t }: { row: InvoiceListRow; t: T }) {
  const state = invoiceState(row);
  const number = state === 'credit' ? (row.credits ?? '') : (row.creditedBy ?? '');
  return <Chip tone={INVOICE_TONE[state]}>{t(`invoices.states.${state}`, { number })}</Chip>;
}

/** A document's number, opening its PDF (a plain link: the PDF is made when it is opened). */
function DocumentLink({ row }: { row: InvoiceListRow }) {
  return (
    <a href={`/invoices/${row.number}`} target="_blank" rel="noopener" className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
      <bdi dir="ltr">{row.number}</bdi>
    </a>
  );
}

/** A credit note's amounts count against the month. */
const signed = (row: InvoiceListRow, amount: number) => (row.type === 'credit_note' ? -amount : amount);

/**
 * The month's tax invoices and credit notes (the prototype's invoices tab), with what they come
 * to and the VAT after credit notes, and the month's documents to download for the archive that
 * ZATCA's generation phase asks for.
 */
async function Invoices({ viewer, month, locale, t }: { viewer: Viewer; month: string; locale: string; t: T }) {
  const data = await invoiceMonth(viewer, month || null);
  const customer = (row: InvoiceListRow) => (row.customerName ? <bdi>{row.customerName}</bdi> : <span className="text-muted">{t('invoices.deleted')}</span>);
  const exportHref = (format: 'csv' | 'zip') => `/finance/export?month=${data.month}&format=${format}`;
  return (
    <>
      <form action="/finance" method="get" className="flex flex-wrap items-center gap-2.5">
        <AutoSelect name="month" label={t('invoices.month')} value={data.month} options={data.months.map((m) => ({ value: m, label: formatMonth(m, locale) }))} />
        <noscript>
          <button type="submit" className={buttonClass('secondary')}>
            {t('show')}
          </button>
        </noscript>
      </form>
      {data.hasVatNumber ? null : (
        <Note tone="late" icon="alert">
          <span>
            {t('invoices.noVat')}{' '}
            <Link href="/settings/shop" className="underline underline-offset-[3px]">
              {t('invoices.addVat')}
            </Link>
          </span>
        </Note>
      )}
      <KpiList wide label={t('invoices.label')}>
        <Kpi label={t('invoices.invoiced')} value={formatMoney(data.invoiced.total, locale)} sub={t('invoices.invoicedCount', { count: data.invoiced.count })} />
        <Kpi label={t('invoices.credited')} value={formatMoney(-data.credited.total, locale)} sub={t('invoices.creditedCount', { count: data.credited.count })} />
        <Kpi
          label={t('invoices.vat')}
          value={formatMoney(data.invoiced.vat - data.credited.vat, locale)}
          sub={t('invoices.vatSub', { amount: formatMoney(data.invoiced.net - data.credited.net, locale) })}
        />
      </KpiList>
      {data.rows.length ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {/* Plain links: the files are made on request, never prefetched. */}
            <a href={exportHref('csv')} className={buttonClass('secondary', 'sm')}>
              <Icon name="download" size={16} />
              {t('invoices.csv')}
            </a>
            <a href={exportHref('zip')} className={buttonClass('secondary', 'sm')}>
              <Icon name="download" size={16} />
              {t('invoices.zip')}
            </a>
            <small className="basis-full text-[12.5px] text-muted">{t('invoices.exportHint')}</small>
          </div>
          <Card title={t('invoices.title')} titleId="invoices-title" className="max-wide:hidden">
            <CardTable label={t('invoices.title')}>
              <table className="k-table" aria-labelledby="invoices-title">
                <thead>
                  <tr>
                    <th scope="col">{t('invoices.columns.document')}</th>
                    <th scope="col">{t('invoices.columns.date')}</th>
                    <th scope="col">{t('invoices.columns.order')}</th>
                    <th scope="col">{t('invoices.columns.customer')}</th>
                    <th scope="col" className="n">
                      {t('invoices.columns.net')}
                    </th>
                    <th scope="col" className="n">
                      {t('invoices.columns.vat')}
                    </th>
                    <th scope="col" className="n">
                      {t('invoices.columns.total')}
                    </th>
                    <th scope="col" className="n">
                      {t('invoices.columns.paid')}
                    </th>
                    <th scope="col">{t('invoices.columns.state')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row" className="whitespace-nowrap">
                        <DocumentLink row={r} />
                      </th>
                      <td className="whitespace-nowrap">{formatDate(r.issuedAt, locale)}</td>
                      <td className="whitespace-nowrap">
                        <Link href={`/orders/${r.orderNumber}?tab=payments`} prefetch={false} className="text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                          {orderNumber(r.orderNumber)}
                        </Link>
                      </td>
                      <td className="max-w-[220px] truncate">{customer(r)}</td>
                      <td className="n whitespace-nowrap">{formatMoney(signed(r, r.net), locale)}</td>
                      <td className="n whitespace-nowrap">{formatMoney(signed(r, r.vat), locale)}</td>
                      <td className="n font-semibold whitespace-nowrap">{formatMoney(signed(r, r.total), locale)}</td>
                      <td className="n whitespace-nowrap">{r.paid === null ? '–' : formatMoney(r.paid, locale)}</td>
                      <td>
                        <InvoiceStateChip row={r} t={t} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardTable>
          </Card>
          <section aria-labelledby="invoices-list" className="flex flex-col gap-2 wide:hidden">
            <h2 id="invoices-list" className="m-0 text-[15px] font-bold">
              {t('invoices.title')}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-1.5 rounded-card border border-line bg-surface p-3">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <DocumentLink row={r} />
                    <InvoiceStateChip row={r} t={t} />
                    <span className="flex-1" />
                    <b className="[font-variant-numeric:tabular-nums]">{formatMoney(signed(r, r.total), locale)}</b>
                  </span>
                  <span className="truncate">{customer(r)}</span>
                  <span className="text-[12.5px] text-muted [font-variant-numeric:tabular-nums]">
                    {formatDate(r.issuedAt, locale)} ·{' '}
                    <Link href={`/orders/${r.orderNumber}?tab=payments`} prefetch={false} className="text-info underline underline-offset-[3px]">
                      {orderNumber(r.orderNumber)}
                    </Link>{' '}
                    · {t('invoices.columns.vat')} {formatMoney(signed(r, r.vat), locale)}
                    {r.paid === null ? null : ` · ${t('invoices.columns.paid')} ${formatMoney(r.paid, locale)}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('invoices.none')}</p>
        </Card>
      )}
    </>
  );
}

/* ---------- balances ---------- */

async function Balances({ viewer, branch, locale, t, to }: { viewer: Viewer; branch: string; locale: string; t: T; to: OrdersT }) {
  const data = await openBalances(viewer, branch || null);
  const value = data.branches.some((b) => b.id === branch) ? branch : '';
  return (
    <>
      <BranchSwitch tab="balances" branches={data.branches} value={value} all locale={locale} t={t} />
      <KpiList wide label={t('balances.label')}>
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
                  <td>
                    {to(`page.payments.kinds.${p.kind}`)} {p.corrected ? <Chip tone="late">{to('page.payments.corrected')}</Chip> : null}
                    {p.note ? (
                      <small className="block text-[12.5px] text-muted">
                        <bdi>{p.note}</bdi>
                      </small>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap">{to(`methods.${p.method}`)}</td>
                  <td>
                    <bdi>{localName(locale, p.staffNameAr, p.staffNameEn)}</bdi>
                  </td>
                  <td className={`n whitespace-nowrap ${p.amount < 0 ? 'text-bad' : ''}`}>
                    {p.corrected ? <s className="text-muted">{formatMoney(p.amount, locale)}</s> : formatMoney(p.amount, locale)}
                  </td>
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
