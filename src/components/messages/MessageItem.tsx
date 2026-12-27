import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { maskedMobile } from '@/domain/customer';
import { PLACEHOLDERS, type MessageStatus, type Placeholder } from '@/domain/messages';
import { LOCALES, type Locale } from '@/i18n/config';
import { formatDateTime } from '@/i18n/format';
import { smsTexts } from '@/server/i18n';
import type { MessageRowView } from '@/server/messages';
import { Bubble } from './Bubble';
import { HandButtons } from './ToSend';

const TONE: Record<MessageStatus, ChipTone> = {
  queued: 'idle',
  sending: 'info',
  sent: 'info',
  delivered: 'good',
  failed: 'bad',
  cancelled: 'idle',
};

/** Notes the shop can read as they are; anything else is the provider's own error. */
const KNOWN_NOTES = [
  'noMobile',
  'printedReceipt',
  'noConsent',
  'off',
  'linkClosed',
  'outdated',
  'optedOut',
  'stopped',
  'campaign',
  'interrupted',
  'shopPaused',
  'shopLocked',
  'notDelivered',
  'noService',
  'notSent',
  'answered',
] as const;
type KnownNote = (typeof KNOWN_NOTES)[number];
const isKnownNote = (note: string): note is KnownNote => (KNOWN_NOTES as readonly string[]).includes(note);

/** Whether a waiting message's time is still to come (read when the page is made). */
const stillToCome = (date: Date) => date.getTime() > Date.now();

/** The values' names in each language, for the messages' bubbles. */
export async function placeholderLabels(): Promise<Record<Locale, Record<Placeholder, string>>> {
  const entries = await Promise.all(
    LOCALES.map(async (lang) => {
      const t = await getTranslations({ locale: lang, namespace: 'customerMessages.placeholders' });
      return [lang, Object.fromEntries(PLACEHOLDERS.map((p) => [p, t(p)]))] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<Locale, Record<Placeholder, string>>;
}

/**
 * One message to a customer, as the outbox and the order page list it: where it stands, when,
 * to which number (its last four digits), why it didn't go, and its text in the customer's
 * language. `title` names what it is about; `actions` can try it again or stop it. One the shop
 * sends itself (decision 342) has its own buttons, for whoever sends them (`hand`).
 */
export async function MessageItem({
  message: m,
  title,
  about,
  actions,
  hand = false,
  labels,
}: {
  message: MessageRowView;
  title: ReactNode;
  /** The customer and the order or design, in the outbox */
  about?: ReactNode;
  actions?: ReactNode;
  hand?: boolean;
  labels: Record<Locale, Record<Placeholder, string>>;
}) {
  const [t, locale] = await Promise.all([getTranslations('customerMessages'), getLocale()]);
  const at = (date: Date) => formatDateTime(date, locale);
  const when = m.byHand
    ? m.status === 'queued'
      ? t(m.task ? 'byHand.item.waiting' : 'byHand.item.later', { at: at(m.sendAt) })
      : m.status === 'sent' && m.sentAt
        ? t('byHand.item.sent', { at: at(m.sentAt) })
        : t('item.stoppedAt', { at: at(m.updatedAt) })
    : m.status === 'queued'
      ? stillToCome(m.sendAt)
        ? t('item.goesAt', { at: at(m.sendAt) })
        : t('item.goesNow')
      : m.status === 'sending'
        ? t('item.sending')
        : m.status === 'sent' && m.sentAt
          ? t('item.sentAt', { at: at(m.sentAt) })
          : m.status === 'delivered' && m.deliveredAt
            ? t('item.deliveredAt', { at: at(m.deliveredAt) })
            : m.status === 'failed'
              ? t('item.failedAt', { at: at(m.updatedAt), tries: m.attempts })
              : t('item.stoppedAt', { at: at(m.updatedAt) });
  const note = m.note ? (isKnownNote(m.note) ? t(`notes.${m.note}`) : t('notes.provider', { error: m.note })) : null;
  const lang = m.language as Locale;
  const stopLink = (await getTranslations({ locale: lang, namespace: 'customerMessages' }))('stopLink');
  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Chip tone={m.task === 'waiting' ? 'late' : TONE[m.status]}>{m.byHand && m.status === 'queued' ? t('byHand.status') : t(`status.${m.status}`)}</Chip>
        <span className="font-semibold">{title}</span>
      </div>
      {about ? <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13.5px]">{about}</div> : null}
      <p className="m-0 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-muted">
        <span>
          {t(`channels.${m.channel}`)} <bdi dir="ltr">{maskedMobile(m.toTail)}</bdi>
        </span>
        <span>{when}</span>
      </p>
      {note ? <p className={`m-0 text-[12.5px] ${m.status === 'failed' ? 'font-semibold text-bad' : 'text-muted'}`}>{note}</p> : null}
      <details className="group">
        <summary className="cursor-pointer text-[12.5px] font-semibold text-muted hover:text-ink">{t('item.text')}</summary>
        <div className="pt-2">
          <Bubble
            body={m.body}
            lang={lang}
            labels={labels[lang]}
            footer={m.kind === 'marketing' ? { text: smsTexts(lang)('optOut', { link: '{link}' }), link: stopLink } : undefined}
          />
        </div>
      </details>
      {m.byHand && hand ? <HandButtons message={m} small /> : null}
      {actions}
    </li>
  );
}
