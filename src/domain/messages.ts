/**
 * Customer messages (brief M7, rules 9 and 12; MSG in prototype/core.js): the shop's templates in
 * Arabic and English, the values each one can use, who gets which message, and when it goes.
 *
 * A message always starts with the shop's name, so the customer knows who wrote; a marketing
 * message always ends with the link that stops offers. Neither is part of the template, so
 * editing a template can't remove them.
 */
import { addDays, riyadhDay, riyadhMoment, riyadhTime, type Day } from './calendar';
import type { Channel } from './customer';

/** The service messages (rule 12): each follows the shop's switch for it. */
export const SERVICE_KEYS = ['confirmed', 'fitting_reminder', 'delayed', 'ready', 'delivered'] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export function isServiceKey(value: unknown): value is ServiceKey {
  return typeof value === 'string' && (SERVICE_KEYS as readonly string[]).includes(value);
}

/** Every kind of customer message: the service messages, the design's approval link (M3) and marketing. */
export const MESSAGE_KINDS = [...SERVICE_KEYS, 'approval', 'marketing'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export function isMessageKind(value: unknown): value is MessageKind {
  return typeof value === 'string' && (MESSAGE_KINDS as readonly string[]).includes(value);
}

/** The values a template can use, written {no}, {date}… as in the prototype. */
export const PLACEHOLDERS = ['no', 'date', 'time', 'branch', 'code', 'balance', 'link'] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

export function isPlaceholder(value: unknown): value is Placeholder {
  return typeof value === 'string' && (PLACEHOLDERS as readonly string[]).includes(value);
}

export type TemplateKind = ServiceKey | 'marketing';

/**
 * What each template can say, and what it must keep: the ready message the pickup code and the
 * balance (rule 9), the reminder its day and time, the delay its new date, and the confirmation
 * and the thank-you the customer's link. A marketing message has no order, so no values.
 */
export const TEMPLATE_VALUES: Record<TemplateKind, { allowed: readonly Placeholder[]; required: readonly Placeholder[] }> = {
  confirmed: { allowed: ['no', 'date', 'branch', 'link'], required: ['link'] },
  fitting_reminder: { allowed: ['no', 'date', 'time', 'branch'], required: ['date', 'time'] },
  delayed: { allowed: ['no', 'date'], required: ['date'] },
  ready: { allowed: ['no', 'code', 'balance', 'branch'], required: ['code', 'balance'] },
  delivered: { allowed: ['no', 'link'], required: ['link'] },
  marketing: { allowed: [], required: [] },
};

export interface TemplateText {
  nameAr: string;
  nameEn: string;
  bodyAr: string;
  bodyEn: string;
}

/** The prototype's wording: a shop starts with it and can change it in Setup. */
export const DEFAULT_TEMPLATES: Record<ServiceKey, TemplateText> = {
  confirmed: {
    nameAr: 'تأكيد الطلب',
    nameEn: 'Order confirmed',
    bodyAr: 'تم تأكيد طلبك {no}. موعد التسليم: {date}. تابع طلبك من هنا: {link}',
    bodyEn: 'Your order {no} is confirmed. Promised date: {date}. Follow it here: {link}',
  },
  fitting_reminder: {
    nameAr: 'تذكير البروفة',
    nameEn: 'Fitting reminder',
    bodyAr: 'تذكير: موعد البروفة {date} الساعة {time} في {branch}.',
    bodyEn: 'Reminder: your fitting is {date} at {time}, {branch}.',
  },
  delayed: {
    nameAr: 'تأخير',
    nameEn: 'Delayed',
    bodyAr: 'نعتذر منك. طلبك {no} يحتاج حتى {date}.',
    bodyEn: 'We are sorry. Order {no} now needs until {date}.',
  },
  ready: {
    nameAr: 'جاهز',
    nameEn: 'Ready',
    bodyAr: 'طلبك {no} جاهز. رمز الاستلام {code}. المبلغ المتبقي: {balance}.',
    bodyEn: 'Order {no} is ready. Pickup code {code}. Balance due: {balance}.',
  },
  delivered: {
    nameAr: 'تم التسليم',
    nameEn: 'Delivered',
    bodyAr: 'شكراً لك. إيصالك: {link}',
    bodyEn: 'Thank you. Your receipt: {link}',
  },
};

// ---------------------------------------------------------------------------
// Template text

/** Characters a template may have in each language: about three Arabic text messages once filled in. */
export const TEMPLATE_MAX = 300;
/** A marketing message's name, as Setup lists it. */
export const TEMPLATE_NAME_MAX = 60;

/** A template's text, cut into what it says and the values it puts in. */
export type TemplatePart = { text: string } | { placeholder: Placeholder };

const TOKEN = /\{([^{}]*)\}/g;

/** The text and its values in order, for showing a template with its values marked. */
export function templateParts(body: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let at = 0;
  for (const match of body.matchAll(TOKEN)) {
    const name = match[1] ?? '';
    if (!isPlaceholder(name)) continue;
    if (match.index > at) parts.push({ text: body.slice(at, match.index) });
    parts.push({ placeholder: name });
    at = match.index + match[0].length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}

/** The values a template uses, each once, in the order they first appear. */
export function placeholdersIn(body: string): Placeholder[] {
  const found: Placeholder[] = [];
  for (const part of templateParts(body)) if ('placeholder' in part && !found.includes(part.placeholder)) found.push(part.placeholder);
  return found;
}

export type TemplateProblem =
  | { kind: 'empty' }
  | { kind: 'tooLong'; max: number }
  /** A value this message can't fill, such as {code} in a delay or a misspelt {dat} */
  | { kind: 'unknown'; name: string }
  /** A { or } that doesn't make a value */
  | { kind: 'brace' }
  /** A value this message must keep */
  | { kind: 'missing'; name: Placeholder };

/** Line breaks as one kind, no spaces at the ends of lines, and at most one empty line in a row. */
export function tidyTemplate(typed: string): string {
  return typed
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A template's text as typed in Setup: tidied, or the first thing wrong with it. */
export function checkTemplate(kind: TemplateKind, typed: string): { ok: true; body: string } | { ok: false; problem: TemplateProblem } {
  const body = tidyTemplate(typed);
  if (!body) return { ok: false, problem: { kind: 'empty' } };
  if (body.length > TEMPLATE_MAX) return { ok: false, problem: { kind: 'tooLong', max: TEMPLATE_MAX } };
  const { allowed, required } = TEMPLATE_VALUES[kind];
  for (const match of body.matchAll(TOKEN)) {
    const name = match[1] ?? '';
    if (!isPlaceholder(name) || !allowed.includes(name)) return { ok: false, problem: { kind: 'unknown', name } };
  }
  if (/[{}]/.test(body.replace(TOKEN, ''))) return { ok: false, problem: { kind: 'brace' } };
  const used = placeholdersIn(body);
  const missing = required.find((p) => !used.includes(p));
  if (missing) return { ok: false, problem: { kind: 'missing', name: missing } };
  return { ok: true, body };
}

/** A marketing message's name as typed: one line, not empty, not too long. */
export function checkTemplateName(typed: string): { ok: true; name: string } | { ok: false; problem: 'empty' | 'tooLong' } {
  const name = typed.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, problem: 'empty' };
  if (name.length > TEMPLATE_NAME_MAX) return { ok: false, problem: 'tooLong' };
  return { ok: true, name };
}

/**
 * Puts the values given into a template; the others stay as written. The customer's link is put
 * in only when the message goes (src/server/messages.ts), so a stored message never holds it.
 */
export function fillTemplate(body: string, values: Partial<Record<Placeholder, string>>): string {
  return body.replace(TOKEN, (whole, name: string) => (isPlaceholder(name) && values[name] !== undefined ? values[name] : whole));
}

/** Whether a message's text waits for the customer's link. */
export const needsLink = (body: string) => placeholdersIn(body).includes('link');

/** The message as the customer reads it: the shop's name first, then the text. */
export function messageText(shop: string, body: string): string {
  return `${shop.trim()}: ${body}`;
}

// ---------------------------------------------------------------------------
// Who gets a message (rule 12)

export interface Recipient {
  /** E.164, or none */
  mobile: string | null;
  channel: Channel;
  marketingConsent: boolean;
  /** Deleted at their request: only the shop's records of their orders remain */
  deleted: boolean;
}

export type MessageChannel = Exclude<Channel, 'receipt'>;

export type NotSent =
  /** No number to send to */
  | 'noMobile'
  /** The customer takes the printed receipt only: no messages at all */
  | 'printedReceipt'
  /** Marketing to a customer who didn't agree to it (rule 12) */
  | 'noConsent'
  /** The shop switched this message off in Setup */
  | 'off';

/**
 * Whether a customer gets a message, and on which channel. Service messages follow the shop's
 * switch for them, unless someone at the shop sends one on purpose (manual); marketing needs the
 * customer's consent. A customer who takes the printed receipt only gets nothing.
 */
export function messageChannel(kind: MessageKind, to: Recipient, options: { enabled: boolean; manual?: boolean }): { ok: true; channel: MessageChannel } | { ok: false; reason: NotSent } {
  if (to.deleted || !to.mobile) return { ok: false, reason: 'noMobile' };
  if (to.channel === 'receipt') return { ok: false, reason: 'printedReceipt' };
  if (kind === 'marketing' && !to.marketingConsent) return { ok: false, reason: 'noConsent' };
  if (isServiceKey(kind) && !options.enabled && !options.manual) return { ok: false, reason: 'off' };
  return { ok: true, channel: to.channel };
}

// ---------------------------------------------------------------------------
// When a message goes

/** The ready and delay messages, which the workshop or the shop may cause late, go from 08:00 to 23:00 Riyadh. */
export const SERVICE_HOURS = { from: '08:00', until: '23:00' } as const;
/** Marketing goes only in the day: 09:00 to 20:00 Riyadh, the narrowest of the sending hours providers give. */
export const MARKETING_HOURS = { from: '09:00', until: '20:00' } as const;

/** The first moment at or after `now` within the hours from `from` to `until` of a Riyadh day. */
function withinHours(now: Date, hours: { from: string; until: string }): Date {
  const day = riyadhDay(now);
  const time = riyadhTime(now);
  if (time < hours.from) return riyadhMoment(day, hours.from);
  if (time >= hours.until) return riyadhMoment(addDays(day, 1), hours.from);
  return now;
}

/**
 * When a message may go. Answers to the customer at the counter (the confirmation, the approval
 * link, the receipt) go at once; the ready and delay messages wait out the night; marketing goes
 * only in the day. The fitting reminder has its own time (reminderAt).
 */
export function sendTime(kind: Exclude<MessageKind, 'fitting_reminder'>, now: Date): Date {
  switch (kind) {
    case 'ready':
    case 'delayed':
      return withinHours(now, SERVICE_HOURS);
    case 'marketing':
      return withinHours(now, MARKETING_HOURS);
    default:
      return now;
  }
}

/** The fitting reminder goes the day before the fitting, at the shop's time (Setup). */
export const DEFAULT_REMINDER_TIME = '17:00';
/** The times Setup offers for it: every half hour from 08:00 to 21:00. */
export const REMINDER_TIMES: readonly string[] = Array.from({ length: 27 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export function isReminderTime(value: unknown): value is string {
  return typeof value === 'string' && REMINDER_TIMES.includes(value);
}

/**
 * When a fitting's reminder goes: the day before, at the shop's time. None when that moment has
 * passed, as for a fitting booked for tomorrow after it: the customer has just been told.
 */
export function reminderAt(fittingAt: Date, reminderTime: string, now: Date): Date | null {
  const at = riyadhMoment(addDays(riyadhDay(fittingAt), -1), reminderTime);
  return at.getTime() > now.getTime() ? at : null;
}

/** A new promised date later than the one before is a delay, which the customer is told about. */
export const isDelay = (from: Day, to: Day) => to > from;

// ---------------------------------------------------------------------------
// Sending and delivery

export const MESSAGE_STATUSES = ['queued', 'sending', 'sent', 'delivered', 'failed', 'cancelled'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Tries before a message counts as failed, and the wait before each try again. */
export const SEND_ATTEMPTS = 4;
const RETRY_SECONDS = [60, 300, 1800] as const;

/** The seconds to wait after `attempts` tries that failed for a passing reason; null when it's time to give up. */
export function retryDelay(attempts: number): number | null {
  if (attempts >= SEND_ATTEMPTS) return null;
  return RETRY_SECONDS[Math.max(0, attempts - 1)] ?? RETRY_SECONDS[0];
}

/** A message caught while sending (the sender stopped): after this, nobody can tell whether it went. */
export const SENDING_STUCK_SECONDS = 120;

export type DeliveryReport = 'delivered' | 'failed';

/**
 * The status after the provider's report on a message: one that went can be delivered or fail,
 * and a later delivery wins over a failure reported before it. Null when the report changes
 * nothing.
 */
export function afterReport(status: MessageStatus, report: DeliveryReport): MessageStatus | null {
  if (status === 'sending' || status === 'sent') return report;
  if (status === 'failed' && report === 'delivered') return 'delivered';
  return null;
}

/** A marketing message waits a day before it can be sent again, so a second tap doesn't send it twice. */
export const MARKETING_RESEND_HOURS = 24;

// ---------------------------------------------------------------------------
// By hand: with no provider connected, the shop sends each message itself (decision 342)

/** Days a message waits for someone at the shop to send it. After them it is old news, and closes as not sent. */
export const HAND_WAIT_DAYS = 3;
/** An offer waits longer: the shop sends so many of them a day, from its own number (decision 475). */
export const HAND_OFFER_WAIT_DAYS = 14;
/** Offers a shop sends by hand in a day, at most: a number that writes to everybody at once passes for a nuisance. */
export const HAND_OFFERS_A_DAY = 50;

/**
 * Where a message the shop sends itself stands: its time is still to come, it can go now, or
 * nobody sent it while it was news. "Ready" waits for as long as it is true: the customer has to
 * come for the order. An offer goes in the day only, as one a provider sends.
 */
export function handWait(kind: MessageKind, sendAt: Date, now: Date): 'later' | 'now' | 'over' {
  const waited = now.getTime() - sendAt.getTime();
  if (waited < 0) return 'later';
  if (kind === 'ready') return 'now';
  if (waited >= (kind === 'marketing' ? HAND_OFFER_WAIT_DAYS : HAND_WAIT_DAYS) * 86_400_000) return 'over';
  return kind === 'marketing' && sendTime('marketing', now) > now ? 'later' : 'now';
}

/** Minutes a message just sent, or put aside, stays where it was, to be opened again or put back. */
export const HAND_UNDO_MINUTES = 10;

/** What can't wait comes first on the list of messages to send: a fitting tomorrow, an order to collect. */
export const HAND_PRESSING = ['fitting_reminder', 'ready', 'delayed', 'approval'] as const satisfies readonly MessageKind[];

/** Then the rest: a confirmation, a thank-you. */
export const HAND_REST = ['confirmed', 'delivered'] as const satisfies readonly MessageKind[];

const HAND_ORDER: readonly MessageKind[] = [...HAND_PRESSING, ...HAND_REST];

/** Sorts the messages to send: by kind, then the one waiting longest first. */
export function byHandOrder(a: { kind: MessageKind; sendAt: Date }, b: { kind: MessageKind; sendAt: Date }): number {
  return HAND_ORDER.indexOf(a.kind) - HAND_ORDER.indexOf(b.kind) || a.sendAt.getTime() - b.sendAt.getTime();
}

/** The messages an order's new message makes pointless while they still wait to be sent by hand. */
export function replacedBy(kind: MessageKind): readonly MessageKind[] {
  return kind === 'ready' ? ['confirmed', 'fitting_reminder', 'delayed', 'ready'] : [kind];
}

/**
 * The address that opens the message, written, to its customer: in WhatsApp (on the phone or on
 * the computer), or in the phone's own text messages for a customer who gets those.
 */
export function handUrl(channel: MessageChannel, mobile: string, text: string): string {
  const words = encodeURIComponent(text);
  // iPhones read the words after &, Android after ?: "?&" is read by both.
  return channel === 'sms' ? `sms:${mobile}?&body=${words}` : `https://wa.me/${mobile.replace(/\D/g, '')}?text=${words}`;
}

// ---------------------------------------------------------------------------
// Length

const GSM7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_EXTENDED = '^{}\\[~]|€';

/**
 * How many text messages a text takes, as phone networks count them: 160 characters in one
 * (153 each when split) for the basic Latin alphabet, 70 (67 when split) once it has Arabic or
 * any other character outside it. A provider charges for each.
 */
export function smsParts(text: string): { unicode: boolean; length: number; parts: number } {
  let units = 0;
  let unicode = false;
  for (const ch of text) {
    if (GSM7.includes(ch)) units += 1;
    else if (GSM7_EXTENDED.includes(ch)) units += 2;
    else {
      unicode = true;
      break;
    }
  }
  const length = unicode ? text.length : units;
  const [single, split] = unicode ? [70, 67] : [160, 153];
  return { unicode, length, parts: length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / split) };
}
