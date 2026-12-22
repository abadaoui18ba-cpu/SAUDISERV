import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ToSendCard } from '@/components/messages/ToSend';
import { designName } from '@/components/studio/text';
import { TakeFoot } from '@/components/take/TakeFoot';
import { TakeFrame } from '@/components/take/TakeFrame';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { designNumber } from '@/domain/design';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatDay, formatMoney } from '@/i18n/format';
import { approvalFileKey } from '@/server/designs';
import { getOrder } from '@/server/orders';
import { requireTaker } from '@/server/viewer';

const ON_ITS_WAY = new Set(['queued', 'sending', 'sent', 'delivered']);

/**
 * The end of an order on the phone (prototype/mobile.js): what was ordered and paid, the
 * customer's signature, and on to the next customer. The confirmation message (M7) replaces the
 * prototype's "Send receipt on WhatsApp", or waits here for the shop to send it itself (decision
 * 342); the printed receipt is for those who take no messages.
 */
export default async function TakeDonePage({ params }: { params: Promise<{ number: string }> }) {
  const viewer = await requireTaker();
  const { number } = await params;
  const order = await getOrder(viewer, number);
  if (!order) notFound();

  const [t, tcat, tm, locale] = await Promise.all([getTranslations('phoneOrder.done'), getTranslations('catalog'), getTranslations('customerMessages'), getLocale()]);
  const design = order.items[0]?.design ?? null;
  const signed = design ? await approvalFileKey(viewer, design.id, design.version, 'signature') : null;
  const money = (halalas: number) => formatMoney(halalas, locale);
  const fitting = order.fitting?.status === 'booked' ? order.fitting : null;
  const confirmation = order.messages.find((m) => m.kind === 'confirmed') ?? null;
  const reason = !order.customer.mobile ? tm('notes.noMobile') : order.customer.channel === 'receipt' ? tm('notes.printedReceipt') : tm('notes.off');
  const rows: [string, string][] = [
    [t('customer'), order.profile.name === order.customer.name ? order.customer.name : `${order.customer.name} · ${order.profile.name}`],
    ...(design ? [[t('design'), `${designName(tcat, design.spec)} · ${designNumber(design.number)} · v${design.version}`] as [string, string]] : []),
    [t('total'), money(order.total)],
    [t('paid'), money(order.paid)],
    [t('balance'), money(order.balance)],
    [t('fitting'), fitting ? formatDateTime(fitting.at, locale) : t('noFitting')],
    [t('promised'), formatDay(order.promisedOn, locale, true)],
  ];

  return (
    <TakeFrame step="order" back="/" done>
      <div className="flex flex-col items-center gap-1.5 pt-3 pb-1 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-good-bg text-good">
          <Icon name="check" size={30} />
        </span>
        <h2 className="m-0 font-display text-[30px] leading-tight font-semibold">
          <bdi dir="ltr">{orderNumber(order.number)}</bdi>
        </h2>
        <p className="m-0 text-muted">{t('created')}</p>
      </div>

      {/* The next thing to do, so before the summary. */}
      {confirmation?.task ? <ToSendCard message={confirmation} /> : null}

      <dl className="m-0 flex flex-col rounded-card border border-line bg-surface px-3.5">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
            <dt className="text-muted">{term}</dt>
            <dd className="m-0 text-end font-semibold [font-variant-numeric:tabular-nums]">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      {design && signed ? (
        <figure className="m-0 flex flex-col gap-1 rounded-lg border border-dashed border-line px-2.5 py-1.5">
          <figcaption className="text-xs text-muted">{t('signature')}</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element -- the customer's drawn signature, from the shop's storage */}
          <img src={`/studio/${design.id}/approval/${design.version}/signature`} alt={t('signature')} width={640} height={200} className="h-14 w-auto self-start rounded bg-white" />
        </figure>
      ) : null}

      {confirmation?.task ? null : confirmation && ON_ITS_WAY.has(confirmation.status) ? (
        <Note tone="info" icon="send">
          {t('message', { channel: tm(`channels.${confirmation.channel}`) })}
        </Note>
      ) : (
        <Note tone="late" icon={confirmation ? 'alert' : 'print'}>
          {confirmation ? t('failed') : t('noMessage', { reason })}
        </Note>
      )}

      <div className="flex flex-wrap gap-2">
        {/* A plain link: the PDF is made when it is opened, never prefetched. */}
        <a href={`/orders/${order.number}/receipt`} target="_blank" rel="noopener" className={buttonClass('secondary')}>
          <Icon name="print" />
          {t('print')}
        </a>
        <Link href={`/orders/${order.number}`} className={buttonClass('secondary')}>
          {t('open')}
        </Link>
      </div>

      <TakeFoot>
        <Link href="/take" className="k-next">
          {t('next')}
        </Link>
      </TakeFoot>
    </TakeFrame>
  );
}
