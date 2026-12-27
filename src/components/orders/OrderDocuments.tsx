import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { FormAction } from '@/components/forms/state';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import type { InvoiceGap } from '@/domain/invoice';
import { formatDate, formatDateTime, formatMoney } from '@/i18n/format';
import type { OrderView } from '@/server/orders';
import { EINV_TONE } from './einv';
import { ButtonForm } from './OrderChanges';

/** Where each missing piece of an invoice is added, for those who may add it. */
function gapHref(gap: InvoiceGap, order: OrderView, may: { setup: boolean; customers: boolean }): string | null {
  if (gap === 'buyerAddress') return may.customers ? `/customers/${order.customer.id}/edit` : null;
  if (!may.setup) return null;
  return gap === 'vatNumber' ? '/settings/shop' : `/settings/branches/${order.branch.id}`;
}

/**
 * The order's tax invoice and its credit note (rule 10), each opening as a PDF; or, when it has
 * none yet, what the invoice still needs and, once nothing is missing, the button that issues it.
 */
export async function InvoiceCard({ order, issue, may }: { order: OrderView; issue: FormAction | null; may: { setup: boolean; customers: boolean } }) {
  if (!order.invoices.length && order.invoiceGaps === null) return null;
  const [locale, t] = await Promise.all([getLocale(), getTranslations('orders.page.invoice')]);
  const gaps = order.invoiceGaps;
  return (
    <Card title={t('title')} titleId="invoice-title">
      {order.invoices.length ? (
        <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="invoice-title">
          {order.invoices.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  {/* A plain link: the PDF is made when it is opened, never prefetched. */}
                  <a href={`/invoices/${i.number}`} target="_blank" rel="noopener" className="font-semibold text-info underline underline-offset-[3px]">
                    <bdi dir="ltr">{i.number}</bdi>
                  </a>
                  <span>{i.type === 'credit_note' ? t('kinds.credit') : t(`kinds.${i.kind}`)}</span>
                  {i.creditedBy ? <Chip tone="bad">{t('cancelledBy', { number: i.creditedBy })}</Chip> : null}
                  {i.einv ? <Chip tone={EINV_TONE[i.einv]}>{t(`einv.${i.einv}`)}</Chip> : null}
                </span>
                <small className="text-[12.5px] text-muted">{formatDateTime(i.issuedAt, locale)}</small>
                {i.type === 'credit_note' ? (
                  <small className="text-[12.5px] text-muted">
                    {t('creditFor', { number: i.credits ?? '' })} <bdi>{i.reason}</bdi>
                  </small>
                ) : null}
              </span>
              <b className="[font-variant-numeric:tabular-nums]">{formatMoney(i.type === 'credit_note' ? -i.total : i.total, locale)}</b>
            </li>
          ))}
        </ul>
      ) : null}
      {gaps && gaps.length ? (
        <>
          <Note tone="late" icon="alert">
            {t('missing')}
          </Note>
          <ul className="m-0 flex list-disc flex-col gap-1 ps-5">
            {gaps.map((gap) => {
              const href = gapHref(gap, order, may);
              return (
                <li key={gap}>
                  {t(`gaps.${gap}`)}
                  {href ? (
                    <>
                      {' · '}
                      <Link href={href} className="text-info underline underline-offset-[3px]">
                        {t(gap === 'buyerAddress' ? 'addOnCustomer' : 'addInSetup')}
                      </Link>
                    </>
                  ) : gap === 'buyerAddress' ? null : (
                    <span className="text-muted"> · {t('ownerAdds')}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {gaps && !gaps.length ? (
        <>
          <p className="m-0 text-[12.5px] text-muted">{t('ready')}</p>
          {issue ? <ButtonForm action={issue} label={t('issue')} small /> : null}
        </>
      ) : null}
    </Card>
  );
}

/**
 * The customer's link to the order (rule 11): the confirmation carries it, the thank-you at the
 * handover carries it again with the receipt; from here it is sent again with a new link (or
 * made, for the shop to send), or stopped, e.g. sent to the wrong number.
 */
export async function CustomerLinkCard({ order, send, stop }: { order: OrderView; send: FormAction | null; stop: FormAction | null }) {
  if (order.cancelledAt) return null;
  const [locale, t] = await Promise.all([getLocale(), getTranslations('orders.page.receipt')]);
  const link = order.receiptLink;
  const messages = order.customer.mobile !== null && order.customer.channel !== 'receipt';
  let status: string;
  if (!link) status = t('none');
  else if (link.state === 'stopped') status = t('stopped');
  else if (link.state === 'expired') status = t('expired', { date: formatDate(link.expiresAt, locale) });
  else status = t(order.byHand ? 'made' : 'open', { date: formatDateTime(link.createdAt, locale), until: formatDate(link.expiresAt, locale) });
  return (
    <Card title={t('title')} titleId="receipt-link-title">
      <p className="m-0">{status}</p>
      <p className="m-0 text-[12.5px] text-muted">{t(!order.deliveredAt ? 'shows' : order.vat ? 'showsReceipt' : 'showsReceiptPlain')}</p>
      {link?.openedAt && link.state === 'open' ? <p className="m-0 text-[12.5px] text-muted">{t('opened', { date: formatDateTime(link.openedAt, locale) })}</p> : null}
      {!order.customer.mobile ? (
        <p className="m-0 text-[12.5px] text-muted">{t('noMobile')}</p>
      ) : order.customer.channel === 'receipt' ? (
        <p className="m-0 text-[12.5px] text-muted">{t('noMessages')}</p>
      ) : null}
      {(send && messages) || (stop && link?.state === 'open') ? (
        <div className="flex flex-wrap items-start gap-2">
          {send && messages ? <ButtonForm action={send} label={order.byHand ? t(link ? 'makeAgain' : 'make') : t(link ? 'sendAgain' : 'send')} small /> : null}
          {stop && link?.state === 'open' ? <ButtonForm action={stop} label={t('stop')} icon="x" variant="danger" small /> : null}
        </div>
      ) : null}
    </Card>
  );
}
