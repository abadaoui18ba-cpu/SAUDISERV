import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { CustomerName } from '@/components/orders/CustomerName';
import { SaleChip } from '@/components/orders/Sale';
import { itemsLine, relDay, STATE_TONE, tapeTone } from '@/components/orders/text';
import { Tape } from '@/components/orders/Tape';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { maskedMobile } from '@/domain/customer';
import { isOrderFilter, isOrderSort, ORDER_FILTERS, ORDER_SORTS, orderNumber, type OrderFilter, type OrderSort } from '@/domain/order';
import { can } from '@/domain/roles';
import { formatMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { listOrders, ORDER_LIST_LIMIT, type OrderListItem } from '@/server/orders';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('orders'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');
type T = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

interface ListState {
  filter: OrderFilter;
  sort: OrderSort;
  q: string;
  branch: string;
}

/** This list with a filter, sort, search and branch; the defaults stay out of the address. A tab chosen after a search looks in that tab only. */
function listHref(s: ListState): string {
  const params = new URLSearchParams();
  if (s.filter !== 'open') params.set('f', s.filter);
  if (s.sort !== 'promised') params.set('sort', s.sort);
  if (s.q) params.set('q', s.q);
  if (s.branch) params.set('branch', s.branch);
  const search = params.toString();
  return `/orders${search ? `?${search}` : ''}`;
}

/**
 * The prototype's orders view: filters with counts, a sort, a search by number, name or
 * mobile, and a branch when the shop has more than one showroom.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ f?: Param; sort?: Param; q?: Param; branch?: Param; find?: Param }> }) {
  const viewer = await requireSection('orders');
  const search = await searchParams;
  const f = one(search.f);
  const s = one(search.sort);
  const q = one(search.q).trim().slice(0, 100);
  const state: ListState = {
    // A search finds the order wherever it is: delivered last month, or under another tab.
    filter: q && search.find !== undefined ? 'all' : isOrderFilter(f) ? f : 'open',
    sort: isOrderSort(s) ? s : 'promised',
    q,
    branch: one(search.branch),
  };
  const [list, t, locale] = await Promise.all([
    listOrders(viewer, { filter: state.filter, sort: state.sort, q: state.q, branchId: state.branch || null }),
    getTranslations('orders'),
    getLocale(),
  ]);
  const branch = list.branches.some((b) => b.id === state.branch) ? state.branch : '';

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('shown', { count: list.items.length })}
        actions={
          can(viewer.role, 'takeOrders') ? (
            <ButtonLink href="/orders/new" variant="primary">
              <Icon name="plus" />
              {t('new')}
            </ButtonLink>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <SegLinks
          label={t('filters.label')}
          items={ORDER_FILTERS.map((filter) => ({
            key: filter,
            href: listHref({ ...state, branch, filter }),
            current: filter === state.filter,
            label: (
              <>
                {t(`filters.${filter}`)}
                <i className="text-xs font-medium not-italic opacity-80 [font-variant-numeric:tabular-nums]">{list.counts[filter]}</i>
              </>
            ),
          }))}
        />
      </div>
      <form action="/orders" method="get" role="search" className="flex flex-wrap items-center gap-2.5">
        {state.filter !== 'open' ? <input type="hidden" name="f" value={state.filter} /> : null}
        <label className="relative flex min-w-[min(100%,260px)] flex-[1_1_260px] items-center">
          <span className="sr-only">{t('search.label')}</span>
          <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
          <input
            type="search"
            name="q"
            defaultValue={state.q}
            placeholder={t('search.placeholder')}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={100}
            className="min-h-11 w-full min-w-0 rounded-full border border-line bg-surface ps-10 pe-4 text-ink placeholder:text-muted"
          />
        </label>
        {list.branches.length > 1 ? (
          <AutoSelect
            name="branch"
            label={t('branch.label')}
            value={branch}
            options={[{ value: '', label: t('branch.all') }, ...list.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]}
          />
        ) : null}
        <AutoSelect name="sort" label={t('sort.label')} value={state.sort} options={ORDER_SORTS.map((o) => ({ value: o, label: t(`sort.${o}`) }))} />
        {/* Pressed, or Enter in the box: a new search. Another sort or showroom sends the form without it, and keeps the tab. */}
        <button type="submit" name="find" value="1" className={buttonClass('secondary')}>
          {t('search.submit')}
        </button>
      </form>

      {list.items.length ? (
        <>
          <section aria-label={t('list.label')} className="overflow-hidden rounded-card border border-line bg-surface max-wide:hidden">
            <OrderTable items={list.items} today={list.today} locale={locale} t={t} />
          </section>
          <ul aria-label={t('list.label')} className="m-0 flex list-none flex-col gap-2 p-0 wide:hidden">
            {list.items.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} today={list.today} locale={locale} t={t} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Card>
          <p className="m-0 text-muted">{state.q || state.filter !== 'all' || branch ? t('list.none') : t('list.empty')}</p>
        </Card>
      )}
      {list.more ? <p className="m-0 text-[12.5px] text-muted">{t('list.more', { count: ORDER_LIST_LIMIT })}</p> : null}
    </>
  );
}

/** The customer's name, under it the person it is for or the masked number, and where a delivery that is ready goes. */
function Who({ order }: { order: OrderListItem }) {
  const under = order.profileName ? <bdi>{order.profileName}</bdi> : order.mobileTail ? <bdi dir="ltr">{maskedMobile(order.mobileTail)}</bdi> : null;
  return (
    <span className="flex min-w-0 flex-col">
      <b className="truncate font-semibold">
        <CustomerName name={order.customerName} walkIn={order.walkIn} />
      </b>
      {under ? <small className="truncate text-[12.5px] text-muted">{under}</small> : null}
      {order.deliveryNote ? (
        <small className="line-clamp-2 text-[12.5px] break-words text-ink">
          <bdi>{order.deliveryNote}</bdi>
        </small>
      ) : null}
    </span>
  );
}

/** The pieces, and the kind of order when it isn't a new one (a rework is free). */
function What({ order, locale, t }: { order: OrderListItem; locale: string; t: T }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span>{itemsLine(t, order.items, locale)}</span>
      {order.type !== 'new' ? <small className="text-[12.5px] text-muted">{t(`types.${order.type}`)}</small> : null}
    </span>
  );
}

/** The total, or "No charge" for rework. */
const totalText = (o: OrderListItem, locale: string, t: T) => (o.type === 'rework' && o.total === 0 ? t('free') : formatMoney(o.total, locale));

function OrderTable({ items, today, locale, t }: { items: OrderListItem[]; today: string; locale: string; t: T }) {
  return (
    <div role="region" aria-label={t('list.label')} tabIndex={0} className="overflow-x-auto">
      <table className="k-table">
        <thead>
          <tr>
            <th scope="col">{t('columns.order')}</th>
            <th scope="col">{t('columns.customer')}</th>
            <th scope="col">{t('columns.items')}</th>
            <th scope="col">{t('columns.stage')}</th>
            <th scope="col">{t('columns.promised')}</th>
            <th scope="col" className="n">
              {t('columns.total')}
            </th>
            <th scope="col" className="n">
              {t('columns.balance')}
            </th>
            <th scope="col">{t('columns.status')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((o) => (
            <tr key={o.id}>
              <th scope="row" className="whitespace-nowrap">
                <Link href={`/orders/${o.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                  {orderNumber(o.number)}
                </Link>
                {o.rush ? (
                  <span className="ms-1.5">
                    <Chip tone="dark">{t('rush')}</Chip>
                  </span>
                ) : null}
                {o.delivery ? (
                  <span className="ms-1.5">
                    <Chip tone="tape">{t('deliver')}</Chip>
                  </span>
                ) : null}
              </th>
              <td className="max-w-[240px]">
                <Who order={o} />
              </td>
              <td>
                <What order={o} locale={locale} t={t} />
              </td>
              <td className="min-w-[130px]">
                {o.counter ? '–' : (
                  <>
                    <span className="mb-1 block text-[12.5px]">{t(`stages.${o.stage}`)}</span>
                    <Tape value={o.progress} tone={tapeTone(o.state)} label={t('progress', { percent: Math.round(o.progress * 100) })} />
                  </>
                )}
              </td>
              <td className={`whitespace-nowrap ${o.state === 'late' ? 'font-semibold text-bad' : ''}`}>{o.counter ? '–' : relDay(t, o.promisedOn, today, locale)}</td>
              <td className="n whitespace-nowrap">{totalText(o, locale, t)}</td>
              <td className={`n whitespace-nowrap ${o.balance > 0 ? 'font-semibold text-late' : ''}`}>{o.balance > 0 ? formatMoney(o.balance, locale) : '–'}</td>
              <td>{o.counter ? <SaleChip takenBack={o.state === 'cancelled'} /> : <Chip tone={STATE_TONE[o.state]}>{t(`states.${o.state}`)}</Chip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One order on a phone: the same facts as a row of the table, stacked. */
function OrderCard({ order: o, today, locale, t }: { order: OrderListItem; today: string; locale: string; t: T }) {
  return (
    <Link
      href={`/orders/${o.number}`}
      prefetch={false}
      className="flex flex-col gap-1.5 rounded-card border border-line bg-surface p-3 text-ink no-underline hover:border-ink"
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <b className="[font-variant-numeric:tabular-nums]">{orderNumber(o.number)}</b>
        {o.rush ? <Chip tone="dark">{t('rush')}</Chip> : null}
        {o.delivery ? <Chip tone="tape">{t('deliver')}</Chip> : null}
        {o.counter ? <SaleChip takenBack={o.state === 'cancelled'} /> : <Chip tone={STATE_TONE[o.state]}>{t(`states.${o.state}`)}</Chip>}
        <span className="flex-1" />
        {o.counter ? null : <span className={`text-[12.5px] whitespace-nowrap ${o.state === 'late' ? 'font-semibold text-bad' : 'text-muted'}`}>{relDay(t, o.promisedOn, today, locale)}</span>}
      </span>
      <Who order={o} />
      <span className="flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted">
        <span>
          {itemsLine(t, o.items, locale)}
          {o.type !== 'new' ? ` · ${t(`types.${o.type}`)}` : null}
          {o.counter ? null : ` · ${t(`stages.${o.stage}`)}`}
        </span>
        <span className="[font-variant-numeric:tabular-nums]">
          {totalText(o, locale, t)}
          {o.balance > 0 ? (
            <>
              {' · '}
              <b className="text-late">
                {t('columns.balance')} {formatMoney(o.balance, locale)}
              </b>
            </>
          ) : null}
        </span>
      </span>
      {o.counter ? null : <Tape value={o.progress} tone={tapeTone(o.state)} label={t('progress', { percent: Math.round(o.progress * 100) })} />}
    </Link>
  );
}
