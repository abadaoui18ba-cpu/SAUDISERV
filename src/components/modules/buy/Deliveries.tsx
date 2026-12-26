import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import type { FormAction } from '@/components/forms/state';
import { formatDateTime, formatMetres, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { Delivery, GoodsRow, OrderPage } from '@/server/modules/buy/orders';
import { contentText, countText, keptIn, LINK, nameOf, type BuyT } from './text';

/** What came of the order, delivery by delivery, the latest first; under each what went back of it, and what was typed by mistake. */
export function Deliveries({ order, owner, locale, t, undo, undoReturn }: { order: OrderPage; owner: boolean; locale: string; t: BuyT; undo: (receiptId: string) => FormAction; undoReturn: (moveId: string) => FormAction }) {
  if (!order.deliveries.length) return null;
  const place = keptIn(order);
  return (
    <Card title={t('order.deliveries')}>
      <ol className="m-0 flex list-none flex-col p-0">
        {order.deliveries.map((d) => (
          <li key={d.id} className="flex flex-col gap-2.5 border-b border-line py-3.5 first:pt-0 last:border-b-0 last:pb-0">
            <DeliveryHead delivery={d} owner={owner} supplierId={order.supplier.id} locale={locale} t={t} />
            {d.undone ? null : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {d.came.map((g) => (
                  <li key={g.id}>
                    <Goods goods={g} stock={order.stock} locale={locale} t={t} />
                  </li>
                ))}
              </ul>
            )}
            {d.went.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-surface-2 px-3 py-2">
                <Chip tone={g.kind === 'swap' ? 'info' : 'late'}>{t(`went.${g.kind === 'in' ? 'back' : g.kind}`)}</Chip>
                <span className="min-w-0 flex-[1_1_200px]">
                  <Goods goods={g} stock={order.stock} locale={locale} t={t} />
                  <span className="block text-[12.5px] text-muted">
                    {[g.reason ? t(`reasons.${g.reason}`) : null, g.amount ? t('order.off', { amount: isolate(formatMoney(g.amount, locale)) }) : null, formatDateTime(g.at, locale)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {owner ? (
                  <ActionForm action={undoReturn(g.id)} className="flex flex-col gap-2">
                    <FormMessage />
                    <SubmitButton variant="secondary" size="sm">
                      {t('order.undoReturn')}
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
            ))}
            {d.undoable ? (
              <details>
                <summary className="inline-flex min-h-9 cursor-pointer items-center text-muted max-wide:min-h-11">{t('order.mistake')}</summary>
                <ActionForm action={undo(d.id)} className="mt-2 flex flex-col gap-3">
                  <p className="m-0 text-muted">{place ? t('order.undoBody', { place }) : t('order.undoBodyPlain')}</p>
                  <FormMessage />
                  <SubmitButton variant="danger" size="sm" className="self-start">
                    {t('order.undo')}
                  </SubmitButton>
                </ActionForm>
              </details>
            ) : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function DeliveryHead({ delivery: d, owner, supplierId, locale, t }: { delivery: Delivery; owner: boolean; supplierId: string; locale: string; t: BuyT }) {
  const bill = !owner || d.undone || d.noBill ? null : d.bill ? (
    <Link href={`/purchasing/invoices/${d.bill.id}`} prefetch={false} className={LINK}>
      {d.bill.number ? t('order.billNumber', { number: isolate(d.bill.number) }) : t('order.bill')}
    </Link>
  ) : (
    <Link href={`/purchasing/invoices/new?supplier=${supplierId}&receipt=${d.id}`} prefetch={false} className="font-semibold text-late underline underline-offset-[3px]">
      {t('order.noBill')}
    </Link>
  );
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <b className={d.undone ? 'text-muted line-through' : undefined}>{formatDateTime(d.at, locale)}</b>
      {d.undone ? <Chip>{t('order.undoneChip')}</Chip> : null}
      <span className="min-w-0 text-[12.5px] text-muted">
        {[d.by ? t('order.by', { name: nameOf(d.by, locale) }) : null, d.theirNumber && !d.bill ? t('bills.theirNumber', { number: isolate(d.theirNumber) }) : null, d.noBill ? t('order.exchangeCame') : null].filter(Boolean).join(' · ')}
      </span>
      {bill}
    </div>
  );
}

/** "Roll 41 · Toray white · 22.90 m · lot A12", or "2 packs of buttons". */
function Goods({ goods: g, stock, locale, t }: { goods: GoodsRow; stock: boolean; locale: string; t: BuyT }) {
  if (g.roll === null) {
    const holds = contentText(t, g.content, g.isCloth ? 'cloth' : 'supply', g.counted, locale);
    return (
      <>
        {t('what', { goods: countText(t, g.count, g.unit), name: nameOf(g, locale) })}
        {holds ? <span className="text-muted"> · {t('need.each', { content: holds })}</span> : null}
      </>
    );
  }
  const roll = t('fields.roll', { number: g.roll });
  return (
    <>
      {stock ? (
        <Link href={`/stock/rolls/${g.roll}`} prefetch={false} className={LINK}>
          {roll}
        </Link>
      ) : (
        roll
      )}
      <span className="text-muted"> · {[nameOf(g, locale), g.content === null ? null : isolate(formatMetres(g.content, locale)), g.lot ? t('fields.lotIs', { lot: isolate(g.lot) }) : null].filter(Boolean).join(' · ')}</span>
    </>
  );
}
