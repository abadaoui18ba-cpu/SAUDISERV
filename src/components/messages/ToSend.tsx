import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { designNumber } from '@/domain/design';
import type { MessageChannel } from '@/domain/messages';
import { orderNumber } from '@/domain/order';
import type { Locale } from '@/i18n/config';
import { TO_SEND_MAX, type HandMessage, type MessageRowView } from '@/server/messages';
import { Bubble } from './Bubble';
import { HandSend, type HandSendLabels } from './HandSend';

/** The send buttons' words in the page's language, for the channel the customer chose. */
export async function handLabels(channel: MessageChannel): Promise<HandSendLabels> {
  const t = await getTranslations('customerMessages');
  return {
    send: t(`byHand.send.${channel}`),
    hint: t(`byHand.hint.${channel}`),
    again: t('byHand.again'),
    copy: t('byHand.copy'),
    copied: t('byHand.copied'),
    mark: t('byHand.mark'),
    sent: t('byHand.sent'),
    undo: t('byHand.undo'),
    drop: t('byHand.drop'),
    dropped: t('byHand.dropped'),
    back: t('byHand.back'),
    changed: t('outbox.changed'),
  };
}

/** The buttons of one message, wherever it is listed; none for one that can't be opened any more. */
export async function HandButtons({ message: m, small }: { message: MessageRowView; small?: boolean }) {
  const task = m.task ?? (m.status === 'sent' ? 'sent' : null);
  if (!m.hand || !task) return null;
  return <HandSend id={m.id} task={task} href={m.hand.href} text={m.hand.text} labels={await handLabels(m.channel)} small={small} />;
}

/** The message as it will arrive, its link included. */
function Written({ message: m }: { message: MessageRowView }) {
  if (!m.hand) return null;
  return <Bubble body={m.hand.text} lang={m.language as Locale} />;
}

/**
 * The next thing to tell the customer, right where it came up (decision 342): the order just taken
 * or just ready, the design to approve. The message, written, and the button that sends it from
 * the shop's own WhatsApp.
 */
export async function ToSendCard({ message: m, className }: { message: MessageRowView; className?: string }) {
  if (!m.hand || !m.task) return null;
  const t = await getTranslations('customerMessages.byHand.tell');
  return (
    <Card title={t(m.kind)} titleId={`send-${m.id}`} className={['border-tape', className].filter(Boolean).join(' ')}>
      <Written message={m} />
      <HandButtons message={m} />
    </Card>
  );
}

/** On the dashboard, as many of those waiting. */
const FIRST = 5;

/** The full list, for whoever opens the dashboard. */
export const TO_SEND_PATH = '/dashboard/messages';

/** The first few to send, with those just sent in their places, so that the next one is always at hand. */
function first(messages: HandMessage[]): HandMessage[] {
  const rows: HandMessage[] = [];
  let waiting = 0;
  for (const m of messages) {
    if (waiting === FIRST) break;
    rows.push(m);
    if (m.task === 'waiting') waiting++;
  }
  return rows;
}

const waitingIn = (messages: HandMessage[]) => messages.filter((m) => m.task === 'waiting').length;

/** On the dashboard: the messages waiting for the shop to send them, the most pressing first. Nothing when there are none. */
export async function ToSendSection({ messages }: { messages: HandMessage[] }) {
  if (!messages.length) return null;
  const t = await getTranslations('customerMessages.byHand');
  const rows = first(messages);
  const rest = waitingIn(messages) - waitingIn(rows);
  return (
    <Card title={t('title')} titleId="to-send" className={waitingIn(rows) ? 'border-tape' : undefined}>
      <p className="m-0 -mt-1.5 text-[12.5px] text-muted">{t('short')}</p>
      <ToSendList messages={rows} labelledBy="to-send" />
      {rest > 0 ? (
        <Link href={TO_SEND_PATH} prefetch={false} className="self-start text-[13px] font-semibold text-info underline underline-offset-[3px]">
          {messages.length < TO_SEND_MAX ? t('more', { count: rest }) : t('all')}
        </Link>
      ) : null}
    </Card>
  );
}

/** The list of messages to send: for whom, about what, and the button of each. */
export async function ToSendList({ messages, labelledBy }: { messages: HandMessage[]; labelledBy: string }) {
  const t = await getTranslations('customerMessages');
  return (
    <ul aria-labelledby={labelledBy} className="m-0 flex list-none flex-col p-0">
      {messages.map((m) => (
        <li key={m.id} className="flex flex-col gap-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <b>
              <bdi>{m.customerName}</bdi>
            </b>
            <span className="text-[13px] text-muted">
              {t(`kinds.${m.kind}`)}
              {m.order ? (
                <>
                  {' · '}
                  <Link href={`/orders/${m.order.number}`} prefetch={false} className="text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                    <bdi dir="ltr">{orderNumber(m.order.number)}</bdi>
                  </Link>
                </>
              ) : m.design ? (
                <>
                  {' · '}
                  <Link href={`/studio/${m.design.id}`} prefetch={false} className="text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                    <bdi dir="ltr">{designNumber(m.design.number)}</bdi>
                  </Link>
                </>
              ) : null}
            </span>
          </div>
          <HandButtons message={m} small />
          <details>
            <summary className="cursor-pointer text-[12.5px] font-semibold text-muted hover:text-ink">{t('item.text')}</summary>
            <div className="pt-2">
              <Written message={m} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
