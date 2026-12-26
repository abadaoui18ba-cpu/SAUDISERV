import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ContactLinks } from '@/components/customers/ContactLinks';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatMoney, signedMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { OrderView } from '@/server/orders';
import { CustomerName } from './CustomerName';
import { itemsLine } from './text';

/*
 * What was sold at the counter, on the page of any order (decision 491): it was handed over as it was paid, so it has
 * no stages, no promised day and no pickup code; it can only be taken back, whole or in part.
 */

/** Sold, or taken back since. */
export async function SaleChip({ takenBack }: { takenBack: boolean }) {
  const t = await getTranslations('sale');
  return <Chip tone={takenBack ? 'bad' : 'idle'}>{t(takenBack ? 'backChip' : 'chip')}</Chip>;
}

const NUMBER = 'text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]';

function SaleLink({ number }: { number: number }) {
  return <Link href={`/orders/${number}`} prefetch={false} className={NUMBER}><bdi dir="ltr">{orderNumber(number)}</bdi></Link>;
}

/** Its number, who bought it and what. */
export async function SaleHeader({ order, locale }: { order: OrderView; locale: string }) {
  const [t, to] = await Promise.all([getTranslations('sale'), getTranslations('orders')]);
  const items = itemsLine(to, order.items.map((i) => ({ quantity: i.quantity, nameAr: i.garment.nameAr, nameEn: i.garment.nameEn })), locale);
  return (
    <header className="k-title flex flex-col gap-1">
      <p className="m-0 flex flex-wrap items-center gap-2">
        <b dir="ltr" className="text-[15px] [font-variant-numeric:tabular-nums]">{orderNumber(order.number)}</b>
        <SaleChip takenBack={order.cancelledAt !== null} />
        {order.cancelledAt ? null : (
          // A plain link: the PDF is made on request, never prefetched.
          <a href={`/orders/${order.number}/receipt`} target="_blank" rel="noopener" className={`${buttonClass('secondary', 'sm')} ms-auto`}><Icon name="print" size={16} />{to('print.receipt')}</a>
        )}
      </p>
      <h1 className="m-0 text-[28px] leading-tight font-semibold max-wide:text-2xl"><CustomerName name={order.customer.deleted ? null : order.customer.name} walkIn={order.customer.walkIn} /></h1>
      <p className="m-0 text-muted">{items} · {t('soldOn', { date: formatDateTime(order.createdAt, locale) })}</p>
    </header>
  );
}

/** Each thing that was sold at its price, who sold it and where, and the order or the sale it goes with. */
export async function SaleOverview({ order, seesCustomers, locale }: { order: OrderView; seesCustomers: boolean; locale: string }) {
  const [t, to] = await Promise.all([getTranslations('sale'), getTranslations('orders')]), { customer, sale } = order;
  const rows: { key: string; term: ReactNode; value: ReactNode }[] = order.items.map((i) => ({
    key: i.id, term: <bdi>{localName(locale, i.garment.nameAr, i.garment.nameEn)}</bdi>, value: to('page.payments.line', { quantity: i.quantity, price: formatMoney(i.unitPrice, locale) }),
  }));
  // An amount off the whole sale is kept on its lines, each with its share: here it is one again.
  const off = order.items.reduce((sum, i) => sum + (i.discount?.amount ?? 0), 0), named = order.items.find((i) => i.discount)?.discount;
  if (named) rows.push({ key: 'off', term: <bdi>{localName(locale, named.nameAr, named.nameEn)}</bdi>, value: signedMoney(-off, locale) });
  rows.push({ key: 'total', term: to('columns.total'), value: <b>{formatMoney(order.total, locale)}</b> });
  if (!customer.walkIn) {
    const name = customer.deleted || !seesCustomers ? <CustomerName name={customer.deleted ? null : customer.name} walkIn={false} /> : <Link href={`/customers/${customer.id}`} className="text-info underline underline-offset-[3px]"><bdi>{customer.name}</bdi></Link>;
    rows.push({ key: 'customer', term: to('page.customer'), value: <>{name}{customer.call ? <ContactLinks mobile={customer.call} className="mt-1.5" /> : null}</> });
  }
  rows.push(
    { key: 'branch', term: to('page.branch'), value: localName(locale, order.branch.nameAr, order.branch.nameEn) },
    { key: 'sold', term: t('sold'), value: to('page.takenValue', { date: formatDateTime(order.createdAt, locale), name: isolate(localName(locale, order.createdByAr, order.createdByEn)) }) },
  );
  if (sale?.withOrder) rows.push({ key: 'with', term: t('withOrder'), value: <SaleLink number={sale.withOrder} /> });
  if (sale?.insteadOf) rows.push({ key: 'instead', term: t('insteadOf'), value: <SaleLink number={sale.insteadOf} /> });
  if (sale?.soldAgain) rows.push({ key: 'again', term: t('again'), value: <SaleLink number={sale.soldAgain} /> });
  return <Card><DefinitionList items={rows} /></Card>;
}

/** What comes back is taken on a page of the products. */
export async function SaleBack({ number }: { number: number }) {
  const t = await getTranslations('sale');
  return (
    <aside aria-labelledby="sale-back" className="flex min-w-0 flex-col gap-4">
      <Card title={t('back.title')} titleId="sale-back">
        <p className="m-0 text-muted">{t('back.what')}</p>
        <ButtonLink href={`/products/sales/${number}/back`} variant="secondary" className="self-start">{t('back.open')}</ButtonLink>
      </Card>
    </aside>
  );
}

/** What was sold with a thobe's order, each sale under its own number. */
export async function SoldWith({ sales, locale }: { sales: OrderView['soldWith']; locale: string }) {
  const to = await getTranslations('orders');
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {sales.map((s) => <li key={s.number}><SaleLink number={s.number} /> · {itemsLine(to, s.items, locale)} · {formatMoney(s.total, locale)}</li>)}
    </ul>
  );
}
