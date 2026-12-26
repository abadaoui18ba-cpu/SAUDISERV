import Link from 'next/link';
import { CustomerName } from '@/components/orders/CustomerName';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Rows } from '@/components/ui/Rows';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatMoney } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';
import type { SaleRow, SalesView } from '@/server/modules/retail/sales';
import { Brief, LINK, listOf, nameOf, type RetailT, type TabProps } from './text';

/** The sales at the counter, the latest first, and what was sold today. */
export function SalesTab({ view, typed, methods, locale, t }: TabProps & { view: SalesView; typed: string; methods: Record<string, string> }) {
  const query = (more: Record<string, string>) => `/products?${new URLSearchParams({ tab: 'sales', ...(view.branchId ? { branch: view.branchId } : {}), ...(typed ? { q: typed } : {}), ...more })}`;
  const what = (s: SaleRow) => listOf(s.lines.map((l) => (l.quantity > 1 ? `${nameOf(l, locale)} ×${l.quantity}` : nameOf(l, locale))), locale);
  const number = (n: number) => <Link href={`/orders/${n}`} prefetch={false} className={`${LINK} [font-variant-numeric:tabular-nums]`}><bdi dir="ltr">{orderNumber(n)}</bdi></Link>;
  return (
    <>
      <KpiList label={t('sales.today')} wide>
        <Kpi label={t('sales.today')} value={formatMoney(view.sold.total, locale)} sub={[t('sales.todayCount', { count: view.sold.count }), ...(view.sold.back ? [t('sales.todayBack', { count: view.sold.back })] : [])].join(' · ')} />
      </KpiList>
      <form action="/products" method="get" role="search" className="flex flex-wrap items-center gap-2.5">
        <input type="hidden" name="tab" value="sales" />
        <label className="relative flex min-w-[min(100%,260px)] flex-[1_1_260px] items-center">
          <span className="sr-only">{t('sales.find.label')}</span>
          <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
          <input type="search" name="q" defaultValue={typed} placeholder={t('sales.find.placeholder')} autoComplete="off" enterKeyHint="search" maxLength={100} className="min-h-10 w-full rounded-lg border border-line bg-surface ps-10 pe-2.5 text-ink placeholder:text-muted max-wide:min-h-11 max-wide:text-base" />
        </label>
        <Button type="submit">{t('sales.find.go')}</Button>
        {view.branches.length > 1 ? <AutoSelect name="branch" label={t('branch')} value={view.branchId ?? ''} options={[{ value: '', label: t('allBranches') }, ...view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]} /> : null}
      </form>
      {view.rows.length ? (
        <Rows
          label={t('tabs.sales')}
          columns={[
            { key: 'number', head: t('sales.columns.number') },
            { key: 'what', head: t('sales.columns.what') },
            { key: 'customer', head: t('sales.columns.customer') },
            { key: 'paid', head: t('sales.columns.paid') },
            { key: 'total', head: t('sales.columns.total'), n: true },
            { key: 'state', head: t('sales.columns.state') },
          ]}
          rows={view.rows.map((s) => {
            const customer = s.walkIn ? '' : <CustomerName name={s.customer} walkIn={false} />, paid = listOf(s.methods.map((m) => methods[m] ?? ''), locale), state = <State sale={s} t={t} />;
            return {
              key: String(s.number),
              name: <>{number(s.number)}<small className="block text-[12.5px] font-normal text-muted">{formatDateTime(s.at, locale)}{view.branches.length > 1 && !view.branchId ? ` · ${nameOf(s.branch, locale)}` : ''}</small></>,
              cells: [what(s), customer, paid, <span key="t" className={s.back ? 'text-muted line-through' : ''}>{formatMoney(s.total, locale)}</span>],
              chip: state,
              brief: <Brief name={number(s.number)} amount={<span className={s.back ? 'text-muted line-through' : ''}>{formatMoney(s.total, locale)}</span>} under={<>{formatDateTime(s.at, locale)} · {what(s)}{s.walkIn ? null : <> · {customer}</>}</>} chip={state} />,
            };
          })}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t(typed ? 'sales.notFound' : 'sales.empty')}</p></Card>
      )}
      {view.older !== null || typed ? (
        <div className="flex flex-wrap gap-2">
          {view.older !== null ? <ButtonLink href={query({ before: String(view.older) })} size="sm">{t('sales.older')}</ButtonLink> : null}
          {typed ? <ButtonLink href="/products?tab=sales" size="sm" variant="quiet">{t('sales.latest')}</ButtonLink> : null}
        </div>
      ) : null}
    </>
  );
}

/** Taken back, sold in place of another, or together with a thobe's order. */
function State({ sale: s, t }: { sale: SaleRow; t: RetailT }) {
  const n = (x: number) => isolate(ltr(orderNumber(x)));
  if (s.back) return <span className="flex flex-col items-start gap-0.5"><Chip tone="bad">{t('sales.back')}</Chip>{s.again ? <small className="text-[12.5px] text-muted">{t('sales.again', { number: n(s.again) })}</small> : null}</span>;
  if (s.insteadOf) return <small className="text-[12.5px] text-muted">{t('sales.insteadOf', { number: n(s.insteadOf) })}</small>;
  return s.withOrder ? <small className="text-[12.5px] text-muted">{t('sales.withOrder', { number: n(s.withOrder) })}</small> : null;
}
