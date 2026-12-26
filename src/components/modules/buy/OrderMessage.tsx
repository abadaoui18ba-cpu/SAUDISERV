import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { Card } from '@/components/ui/Card';
import type { FormAction } from '@/components/forms/state';
import { purchaseNumber } from '@/domain/order';
import { formatDay, formatMoney } from '@/i18n/format';
import { ltr } from '@/i18n/text';
import type { OrderPage } from '@/server/modules/buy/orders';
import { MessageBox } from './MessageBox';
import { contentText, countText, nameOf, type BuyT } from './text';

/** What the shop writes to the supplier, in the supplier's language; without the amount too, for a price that is still to be agreed. */
export async function supplierMessage(o: OrderPage, shop: { nameAr: string; nameEn: string | null }): Promise<{ plain: string; priced: string | null }> {
  const locale = o.supplier.language;
  const t = await getTranslations({ locale, namespace: 'buy' });
  const lines = o.lines.filter((l) => (o.deliveries.length ? l.toCome : l.count) > 0).map((l) => {
    const holds = contentText(t, l.content, l.kind, l.counted, locale);
    return t('message.line', { goods: countText(t, o.deliveries.length ? l.toCome : l.count, l.unit), name: [nameOf(l, locale), holds ? t('message.holds', { content: holds }) : null].filter(Boolean).join(' ') });
  });
  const words = [
    t('message.hello', { person: o.supplier.person ? ` ${o.supplier.person}` : '' }),
    t('message.intro', { shop: nameOf(shop, locale), number: ltr(purchaseNumber(o.number)) }),
    ...lines,
    t('message.delivery', { branch: nameOf(o.branch, locale), day: formatDay(o.expectedOn, locale) }),
    o.note,
  ].filter((x): x is string => Boolean(x));
  const { totals } = o;
  // Goods still to come of an order that came in part: what they cost was said when it was sent.
  const priced = totals && totals.total && !totals.unpriced && !o.deliveries.length ? [...words, t(o.vatPercent ? 'message.totalVat' : 'message.total', { amount: formatMoney(totals.total, locale) }), t('message.confirmPrice')].join('\n') : null;
  return { plain: [...words, t('message.confirm')].join('\n'), priced };
}

/** The message, to send from the shop's own WhatsApp; and, for an order that wasn't sent, the button that says it was. */
export async function OrderMessage({ order, shop, sent, t }: { order: OrderPage; shop: { nameAr: string; nameEn: string | null }; /** Says it was sent */ sent: FormAction; t: BuyT }) {
  const texts = await supplierMessage(order, shop);
  return (
    <Card title={t('message.title')} id="message">
      <MessageBox texts={texts} lang={order.supplier.language} mobile={order.supplier.mobile} />
      <p className="m-0 text-[12.5px] text-muted">{t(order.supplier.mobile ? 'message.how' : 'message.noMobile')}</p>
      {order.state === 'draft' ? (
        <ActionForm action={sent} className="flex flex-col gap-3">
          <FormMessage />
          <SubmitButton className="self-start">{t('message.sent')}</SubmitButton>
        </ActionForm>
      ) : null}
    </Card>
  );
}
