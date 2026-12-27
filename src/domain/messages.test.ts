import { describe, expect, it } from 'vitest';
import { riyadhMoment } from './calendar';
import { orderLinkExpiry } from './invoice';
import {
  afterReport,
  byHandOrder,
  checkTemplate,
  checkTemplateName,
  DEFAULT_TEMPLATES,
  fillTemplate,
  HAND_PRESSING,
  HAND_REST,
  HAND_WAIT_DAYS,
  handUrl,
  handWait,
  isDelay,
  isReminderTime,
  messageChannel,
  messageText,
  needsLink,
  placeholdersIn,
  REMINDER_TIMES,
  reminderAt,
  replacedBy,
  retryDelay,
  SEND_ATTEMPTS,
  sendTime,
  SERVICE_KEYS,
  smsParts,
  templateParts,
  TEMPLATE_MAX,
  TEMPLATE_VALUES,
  tidyTemplate,
  type MessageKind,
  type Recipient,
} from './messages';

const at = (day: string, time: string) => riyadhMoment(day, time);

describe('the default templates', () => {
  it('are the prototype’s wording, valid in both languages', () => {
    for (const key of SERVICE_KEYS) {
      const text = DEFAULT_TEMPLATES[key];
      expect(checkTemplate(key, text.bodyAr)).toEqual({ ok: true, body: text.bodyAr });
      expect(checkTemplate(key, text.bodyEn)).toEqual({ ok: true, body: text.bodyEn });
      expect(placeholdersIn(text.bodyAr)).toEqual(placeholdersIn(text.bodyEn));
    }
    expect(DEFAULT_TEMPLATES.ready.bodyEn).toBe('Order {no} is ready. Pickup code {code}. Balance due: {balance}.');
  });

  it('keep the pickup code and the balance in the ready message (rule 9)', () => {
    expect(TEMPLATE_VALUES.ready.required).toEqual(['code', 'balance']);
    const filled = fillTemplate(DEFAULT_TEMPLATES.ready.bodyAr, { no: 'A-1049', code: '4821', balance: '120 ر.س' });
    expect(filled).toBe('طلبك A-1049 جاهز. رمز الاستلام 4821. المبلغ المتبقي: 120 ر.س.');
  });
});

describe('a template’s text', () => {
  it('is cut into its words and its values', () => {
    expect(templateParts('Order {no} is ready. Code {code}.')).toEqual([{ text: 'Order ' }, { placeholder: 'no' }, { text: ' is ready. Code ' }, { placeholder: 'code' }, { text: '.' }]);
    expect(templateParts('{link}')).toEqual([{ placeholder: 'link' }]);
    // Something in braces that isn't a value stays text.
    expect(templateParts('a {x} b')).toEqual([{ text: 'a {x} b' }]);
    expect(placeholdersIn('{date} {time} {date}')).toEqual(['date', 'time']);
  });

  it('is tidied: one kind of line break, no stray spaces, at most one empty line', () => {
    expect(tidyTemplate('  Hello  there \r\n\r\n\r\n\r\nBye\t ')).toBe('Hello there\n\nBye');
  });

  it('can only use the values its message has, and must keep the ones it needs', () => {
    expect(checkTemplate('delayed', '   ')).toEqual({ ok: false, problem: { kind: 'empty' } });
    expect(checkTemplate('delayed', 'x'.repeat(TEMPLATE_MAX) + ' {date}')).toEqual({ ok: false, problem: { kind: 'tooLong', max: TEMPLATE_MAX } });
    expect(checkTemplate('delayed', 'Late until {dat}')).toEqual({ ok: false, problem: { kind: 'unknown', name: 'dat' } });
    expect(checkTemplate('delayed', 'Late until {date}, code {code}')).toEqual({ ok: false, problem: { kind: 'unknown', name: 'code' } });
    expect(checkTemplate('delayed', 'Late until {date} }')).toEqual({ ok: false, problem: { kind: 'brace' } });
    expect(checkTemplate('delayed', 'Late until {date')).toEqual({ ok: false, problem: { kind: 'brace' } });
    expect(checkTemplate('ready', 'Ready! Code {code}.')).toEqual({ ok: false, problem: { kind: 'missing', name: 'balance' } });
    expect(checkTemplate('ready', 'Ready! Balance {balance}.')).toEqual({ ok: false, problem: { kind: 'missing', name: 'code' } });
    expect(checkTemplate('confirmed', 'Your order {no} is confirmed.')).toEqual({ ok: false, problem: { kind: 'missing', name: 'link' } });
    expect(checkTemplate('fitting_reminder', 'See you {date}.')).toEqual({ ok: false, problem: { kind: 'missing', name: 'time' } });
    expect(checkTemplate('ready', '  Ready {no}:\n code {code}, {balance}  ')).toEqual({ ok: true, body: 'Ready {no}:\ncode {code}, {balance}' });
  });

  it('of a marketing message has no values: it has no order', () => {
    expect(checkTemplate('marketing', 'Eid offers are here.')).toEqual({ ok: true, body: 'Eid offers are here.' });
    expect(checkTemplate('marketing', 'Your order {no}')).toEqual({ ok: false, problem: { kind: 'unknown', name: 'no' } });
    expect(checkTemplateName('  Eid   offer ')).toEqual({ ok: true, name: 'Eid offer' });
    expect(checkTemplateName(' ')).toEqual({ ok: false, problem: 'empty' });
    expect(checkTemplateName('x'.repeat(61))).toEqual({ ok: false, problem: 'tooLong' });
  });

  it('is filled with the values given; the link waits until the message goes', () => {
    const body = fillTemplate(DEFAULT_TEMPLATES.confirmed.bodyEn, { no: 'A-1049', date: '27 December 2026' });
    expect(body).toBe('Your order A-1049 is confirmed. Promised date: 27 December 2026. Follow it here: {link}');
    expect(needsLink(body)).toBe(true);
    expect(fillTemplate(body, { link: 'https://example.test/r/abc' })).toBe('Your order A-1049 is confirmed. Promised date: 27 December 2026. Follow it here: https://example.test/r/abc');
    // A value is put in as written, never read again for values.
    expect(fillTemplate('{branch}: {date}', { branch: 'Olaya {date}', date: '1 May' })).toBe('Olaya {date}: 1 May');
  });

  it('starts with the shop’s name', () => {
    expect(messageText(' Al Noor Tailoring ', 'Order A-1049 is ready.')).toBe('Al Noor Tailoring: Order A-1049 is ready.');
  });
});

describe('who gets a message (rule 12)', () => {
  const customer: Recipient = { mobile: '+966500000001', channel: 'whatsapp', marketingConsent: false, deleted: false };

  it('service messages follow the shop’s switch, unless sent on purpose', () => {
    expect(messageChannel('ready', customer, { enabled: true })).toEqual({ ok: true, channel: 'whatsapp' });
    expect(messageChannel('ready', { ...customer, channel: 'sms' }, { enabled: true })).toEqual({ ok: true, channel: 'sms' });
    expect(messageChannel('ready', customer, { enabled: false })).toEqual({ ok: false, reason: 'off' });
    expect(messageChannel('delivered', customer, { enabled: false, manual: true })).toEqual({ ok: true, channel: 'whatsapp' });
    expect(messageChannel('approval', customer, { enabled: false })).toEqual({ ok: true, channel: 'whatsapp' });
  });

  it('marketing goes only to customers who agreed to it', () => {
    expect(messageChannel('marketing', customer, { enabled: true })).toEqual({ ok: false, reason: 'noConsent' });
    expect(messageChannel('marketing', { ...customer, marketingConsent: true }, { enabled: true })).toEqual({ ok: true, channel: 'whatsapp' });
  });

  it('nothing goes without a number, to a deleted customer, or to one who takes the printed receipt only', () => {
    expect(messageChannel('ready', { ...customer, mobile: null }, { enabled: true })).toEqual({ ok: false, reason: 'noMobile' });
    expect(messageChannel('ready', { ...customer, deleted: true }, { enabled: true })).toEqual({ ok: false, reason: 'noMobile' });
    expect(messageChannel('ready', { ...customer, channel: 'receipt' }, { enabled: true, manual: true })).toEqual({ ok: false, reason: 'printedReceipt' });
    expect(messageChannel('marketing', { ...customer, channel: 'receipt', marketingConsent: true }, { enabled: true })).toEqual({ ok: false, reason: 'printedReceipt' });
  });
});

describe('when a message goes', () => {
  it('answers to the customer at the counter go at once, even at night', () => {
    for (const kind of ['confirmed', 'delivered', 'approval'] as const) expect(sendTime(kind, at('2026-12-20', '02:00'))).toEqual(at('2026-12-20', '02:00'));
  });

  it('the ready and delay messages wait out the night, until 08:00', () => {
    expect(sendTime('ready', at('2026-12-20', '12:00'))).toEqual(at('2026-12-20', '12:00'));
    expect(sendTime('ready', at('2026-12-20', '22:59'))).toEqual(at('2026-12-20', '22:59'));
    expect(sendTime('ready', at('2026-12-20', '23:00'))).toEqual(at('2026-12-21', '08:00'));
    expect(sendTime('delayed', at('2026-12-20', '06:30'))).toEqual(at('2026-12-20', '08:00'));
  });

  it('marketing goes only from 09:00 to 20:00 Riyadh', () => {
    expect(sendTime('marketing', at('2026-12-20', '08:59'))).toEqual(at('2026-12-20', '09:00'));
    expect(sendTime('marketing', at('2026-12-20', '19:59'))).toEqual(at('2026-12-20', '19:59'));
    expect(sendTime('marketing', at('2026-12-20', '20:00'))).toEqual(at('2026-12-21', '09:00'));
    // 21:30 UTC is already 00:30 the next day in Riyadh.
    expect(sendTime('marketing', new Date('2026-12-20T21:30:00Z'))).toEqual(at('2026-12-21', '09:00'));
  });

  it('the fitting reminder goes the day before, at the shop’s time, unless that has passed', () => {
    const fitting = at('2026-12-27', '10:30');
    expect(reminderAt(fitting, '17:00', at('2026-12-20', '12:00'))).toEqual(at('2026-12-26', '17:00'));
    expect(reminderAt(fitting, '08:00', at('2026-12-20', '12:00'))).toEqual(at('2026-12-26', '08:00'));
    expect(reminderAt(fitting, '17:00', at('2026-12-26', '17:00'))).toBeNull();
    expect(reminderAt(fitting, '17:00', at('2026-12-26', '18:30'))).toBeNull();
    expect(REMINDER_TIMES[0]).toBe('08:00');
    expect(REMINDER_TIMES.at(-1)).toBe('21:00');
    expect(isReminderTime('17:30')).toBe(true);
    expect(isReminderTime('17:15')).toBe(false);
    expect(isReminderTime('23:00')).toBe(false);
  });

  it('a later promised date is a delay; an earlier one is not', () => {
    expect(isDelay('2026-12-27', '2026-12-29')).toBe(true);
    expect(isDelay('2026-12-27', '2026-12-26')).toBe(false);
    expect(isDelay('2026-12-27', '2026-12-27')).toBe(false);
  });

  it('a link sent before the handover works until 90 days after the promised day', () => {
    expect(orderLinkExpiry(at('2026-12-20', '12:00'), '2026-12-27')).toEqual(new Date(at('2026-12-28', '00:00').getTime() + 90 * 86_400_000));
    // A promised day already past counts from now.
    expect(orderLinkExpiry(at('2026-12-20', '12:00'), '2026-12-10')).toEqual(new Date(at('2026-12-20', '12:00').getTime() + 90 * 86_400_000));
  });
});

describe('sending', () => {
  it('tries four times, waiting longer each time, then gives up', () => {
    expect(SEND_ATTEMPTS).toBe(4);
    expect([1, 2, 3, 4].map(retryDelay)).toEqual([60, 300, 1800, null]);
  });

  it('takes the provider’s report on a message that went', () => {
    expect(afterReport('sent', 'delivered')).toBe('delivered');
    expect(afterReport('sent', 'failed')).toBe('failed');
    expect(afterReport('sending', 'delivered')).toBe('delivered');
    expect(afterReport('failed', 'delivered')).toBe('delivered');
    expect(afterReport('delivered', 'failed')).toBeNull();
    expect(afterReport('queued', 'delivered')).toBeNull();
    expect(afterReport('cancelled', 'delivered')).toBeNull();
  });
});

describe('sending by hand', () => {
  const made = at('2026-09-14', '17:30');
  const after = (hours: number) => new Date(made.getTime() + hours * 3_600_000);

  it('a message waits for its time, then for three days: after that it is no longer news', () => {
    expect(handWait('fitting_reminder', made, after(-1))).toBe('later');
    expect(handWait('fitting_reminder', made, made)).toBe('now');
    expect(handWait('confirmed', made, after(HAND_WAIT_DAYS * 24 - 1))).toBe('now');
    expect(handWait('confirmed', made, after(HAND_WAIT_DAYS * 24))).toBe('over');
  });

  it('“ready” waits for as long as it is true: the customer has to come', () => {
    expect(handWait('ready', made, after(40 * 24))).toBe('now');
    expect(handWait('ready', made, after(-1))).toBe('later');
  });

  it('what can’t wait comes first, then the one waiting longest', () => {
    const rows: { kind: MessageKind; sendAt: Date }[] = [
      { kind: 'delivered', sendAt: after(0) },
      { kind: 'confirmed', sendAt: after(1) },
      { kind: 'ready', sendAt: after(9) },
      { kind: 'approval', sendAt: after(2) },
      { kind: 'ready', sendAt: after(3) },
      { kind: 'delayed', sendAt: after(4) },
      { kind: 'fitting_reminder', sendAt: after(10) },
    ];
    expect(rows.sort(byHandOrder).map((r) => r.kind)).toEqual(['fitting_reminder', 'ready', 'ready', 'delayed', 'approval', 'confirmed', 'delivered']);
    expect(rows.filter((r) => r.kind === 'ready').map((r) => r.sendAt)).toEqual([after(3), after(9)]);
    // Every message of an order or a design has its place; offers have none.
    expect([...HAND_PRESSING, ...HAND_REST].sort()).toEqual([...SERVICE_KEYS, 'approval'].sort());
  });

  it('a newer message replaces those that now say less: once ready, only that is worth sending', () => {
    expect(replacedBy('ready')).toEqual(['confirmed', 'fitting_reminder', 'delayed', 'ready']);
    expect(replacedBy('delayed')).toEqual(['delayed']);
    expect(replacedBy('approval')).toEqual(['approval']);
  });

  it('opens WhatsApp, or the phone’s text messages, with the message written to the customer’s number', () => {
    const text = 'خياط النور: طلبك A-1007 جاهز. المتبقي: 120 ر.س.\nhttps://usekhayt.com/r/abc?x=1&y=2';
    const chat = new URL(handUrl('whatsapp', '+966551234567', text));
    expect(`${chat.origin}${chat.pathname}`).toBe('https://wa.me/966551234567');
    expect(chat.searchParams.get('text')).toBe(text);
    expect([...chat.searchParams.keys()]).toEqual(['text']);
    const sms = handUrl('sms', '+966551234567', text);
    expect(sms.startsWith('sms:+966551234567?&body=')).toBe(true);
    expect(decodeURIComponent(sms.split('body=')[1] ?? '')).toBe(text);
  });
});

describe('the length of a text message', () => {
  it('counts 160 Latin characters to a message, 153 when split', () => {
    expect(smsParts('')).toEqual({ unicode: false, length: 0, parts: 0 });
    expect(smsParts('a'.repeat(160))).toEqual({ unicode: false, length: 160, parts: 1 });
    expect(smsParts('a'.repeat(161))).toEqual({ unicode: false, length: 161, parts: 2 });
    expect(smsParts('a'.repeat(306))).toEqual({ unicode: false, length: 306, parts: 2 });
    // A brace or a euro sign takes two places.
    expect(smsParts('{}')).toEqual({ unicode: false, length: 4, parts: 1 });
  });

  it('counts 70 to a message, 67 when split, once there is Arabic', () => {
    expect(smsParts('ج'.repeat(70))).toEqual({ unicode: true, length: 70, parts: 1 });
    expect(smsParts('ج'.repeat(71))).toEqual({ unicode: true, length: 71, parts: 2 });
    expect(smsParts(`${'a'.repeat(100)}ج`)).toEqual({ unicode: true, length: 101, parts: 2 });
  });
});
