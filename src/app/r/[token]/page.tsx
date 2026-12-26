import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LinkFrame } from '@/components/link/LinkFrame';
import { OrderStatus } from '@/components/link/OrderStatus';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { RECEIPT_LINK_DAYS } from '@/domain/invoice';
import { orderNumber } from '@/domain/order';
import { isRobot } from '@/domain/tracking';
import { formatDate, formatMoney, signedMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { openReceipt } from '@/server/receipts';
import { userAgent } from '@/server/request';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('receiptLink');
  // The words of the link's preview where it is shared: the shop's customer reads them, so nothing about Khayt.
  return { title: t('pageTitle'), description: t('metaDescription'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/**
 * The customer's link to their order (brief rule 11): no sign-in, the token is the key. The
 * confirmation sends it, and the thank-you at the handover sends it again. It shows where the
 * order stands (the prototype's customer view), the pickup code once it is ready, the pieces,
 * what was paid, and its tax invoice and credit note as PDFs; never staff names, notes, costs
 * or margins. "Pay online" isn't there: payments are taken at the shop in release 1.
 */
export default async function ReceiptLinkPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ print?: string | string[] }> }) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const page = await openReceipt(token, !isRobot(await userAgent()));
  if (!page) notFound();
  const [locale, t, to] = await Promise.all([getLocale(), getTranslations('receiptLink'), getTranslations('orders')]);
  const order = page.order;

  if (!order) {
    const [title, text] = page.state === 'stopped' ? [t('stoppedTitle'), t('stoppedBody')] : [t('expiredTitle'), t('expiredBody', { days: RECEIPT_LINK_DAYS })];
    return (
      <LinkFrame shop={page.shop} logoSrc={page.shop.hasLogo ? `/r/${token}/logo` : null} phone={null}>
        <section className="flex max-w-xl flex-col gap-3 py-4">
          <h1 className="k-title m-0 font-display text-[28px] leading-[1.2] font-semibold">{title}</h1>
          <p className="m-0 text-base text-muted">{text}</p>
        </section>
      </LinkFrame>
    );
  }

  const number = orderNumber(order.number);
  const rows: { key: string; term: ReactNode; value: string }[] = order.items.flatMap((i, n) => {
    const line = { key: `item-${n}`, term: to('item', { quantity: i.quantity, name: localName(locale, i.nameAr, i.nameEn) }) };
    if (!i.discount) return [{ ...line, value: i.total === 0 ? to('free') : formatMoney(i.total, locale) }];
    const name = localName(locale, i.discount.nameAr, i.discount.nameEn);
    return [
      { ...line, value: formatMoney(i.unitPrice * i.quantity, locale) },
      { key: `offer-${n}`, term: to.rich('take.offer.row', { name, b: (chunks) => <bdi>{chunks}</bdi> }), value: signedMoney(-i.discount.amount, locale) },
    ];
  });
  rows.push(
    { key: 'total', term: t('total'), value: formatMoney(order.total, locale) },
    { key: 'paid', term: t('paid'), value: formatMoney(order.paid, locale) },
  );
  if (!order.cancelledAt && (!order.sale || order.balance > 0)) rows.push({ key: 'balance', term: t('balance'), value: formatMoney(Math.max(0, order.balance), locale) });

  return (
    <LinkFrame shop={page.shop} logoSrc={page.shop.hasLogo ? `/r/${token}/logo` : null} subtitle={isolate(t(order.sale ? 'sale.number' : 'order', { number }))} phone={order.branch.phone}>
      {order.cancelledAt ? (
        <section className="flex flex-col gap-1">
          <h1 className="k-title m-0 font-display text-[28px] leading-[1.2] font-semibold">{t(order.sale ? 'sale.backTitle' : 'cancelledTitle')}</h1>
          <p className="m-0 text-muted">{t(order.sale ? 'sale.back' : 'cancelled', { date: formatDate(order.cancelledAt, locale) })}</p>
        </section>
      ) : order.sale ? (
        <h1 className="k-title m-0 font-display text-[28px] leading-[1.2] font-semibold">{t('sale.title')}</h1>
      ) : (
        <div className="w-full max-w-md">
          <OrderStatus
            status={{
              stage: order.stage,
              delivered: !!order.deliveredAt,
              delivery: order.delivery,
              promisedOn: order.promisedOn,
              late: order.late,
              pickupCode: order.pickupCode,
              balance: order.balance,
            }}
          />
        </div>
      )}
      <p className="m-0 text-muted">
        <bdi dir="ltr">{number}</bdi> · {localName(locale, order.branch.nameAr, order.branch.nameEn)} ·{' '}
        {order.sale ? t('sale.on', { date: formatDate(order.createdAt, locale) }) : order.deliveredAt ? t('handedOver', { date: formatDate(order.deliveredAt, locale) }) : t('taken', { date: formatDate(order.createdAt, locale) })}
      </p>
      {page.shop.isDemo ? <Note tone="info">{t('demo')}</Note> : null}
      {query.print === 'failed' ? (
        <Note tone="bad" icon="alert">
          <span role="alert">{t('printFailed')}</span>
        </Note>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={order.deliveredAt ? t('title') : t('items')} titleId="receipt-items">
          <DefinitionList items={rows} />
          <p className="m-0 text-[12.5px] text-muted empty:hidden">
            {order.cancelledAt || order.balance > 0 ? null : `${t('settled')} `}
            {order.vat ? t('vatIncluded') : null}
          </p>
        </Card>
        <div className="flex flex-col gap-4">
          {order.documents.length ? (
            <Card title={t('documents')} titleId="receipt-documents">
              <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-labelledby="receipt-documents">
                {order.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-baseline gap-x-2">
                    {/* A plain link: the PDF is made when it is opened. */}
                    <a href={`/r/${token}/${d.number}`} target="_blank" rel="noopener" className="font-semibold text-info underline underline-offset-[3px]">
                      <bdi dir="ltr">{d.number}</bdi> · {t('pdf')}
                    </a>
                    <span>{d.type === 'credit_note' ? t('kinds.credit') : t(`kinds.${d.kind}`)}</span>
                    <span className="text-muted">{formatDate(d.issuedAt, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {order.payments.length ? (
            <Card title={t('payments')} titleId="receipt-payments">
              <DefinitionList
                items={order.payments.map((p, n) => ({
                  key: `payment-${n}`,
                  term: `${formatDate(p.at, locale)} · ${to(`page.payments.kinds.${p.kind}`)} · ${to(`methods.${p.method}`)}`,
                  value: formatMoney(p.amount, locale),
                }))}
              />
            </Card>
          ) : null}
        </div>
      </div>
      <p className="m-0 text-[12.5px] text-muted">{t('worksUntil', { date: formatDate(page.expiresAt, locale) })}</p>
    </LinkFrame>
  );
}
