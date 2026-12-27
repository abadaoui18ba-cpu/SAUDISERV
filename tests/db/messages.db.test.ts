/**
 * Customer messages through the real services, as the app's database role (brief M7, rules 9 and
 * 12): the shop's templates and switches in Setup, the messages an order causes and when each
 * goes, the customer's changes, marketing and the link that stops it, the sender with its tries
 * again and the provider's reports, and the outbox.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Language, OutboundMessage } from '@/generated/prisma/client';
import { addDays, riyadhDay, riyadhMoment } from '@/domain/calendar';
import type { Channel } from '@/domain/customer';
import { orderLinkExpiry, receiptLinkExpiry } from '@/domain/invoice';
import { DEFAULT_REMINDER_TIME, DEFAULT_TEMPLATES, fillTemplate, SERVICE_KEYS, sendTime, type MessageKind, type MessageStatus } from '@/domain/messages';
import { orderNumber } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { formatDay, formatMoney, formatTime } from '@/i18n/format';
import { saveDirectGarment } from '@/server/catalog';
import { exportCustomer, saveCustomer, type CustomerInput } from '@/server/customers';
import { db } from '@/server/db';
import { linkHash, linkHashFor, linkToken, linkUrl } from '@/server/link-tokens';
import {
  deleteMarketingTemplate,
  getMessageSetup,
  openOptOut,
  optOut,
  outbox,
  retryMessage,
  saveMarketingTemplate,
  saveReminderTime,
  saveServiceTemplate,
  sendMarketing,
  sendOrderLink,
  setTemplateEnabled,
  stopMessage,
} from '@/server/messages';
import { bookFitting, cancelOrder, changePromisedDate, closeFitting, createOrder, type NewOrderInput } from '@/server/orders';
import { handOver } from '@/server/payments';
import { advancePiece, movePieceBack } from '@/server/production';
import type { MessageProvider } from '@/server/provider';
import { stopReceipt } from '@/server/receipts';
import { dispatchMessage, MessageBusyError, recordReport } from '@/server/sending';
import { devOutboxStatuses } from '@/server/sms';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, sendQueued, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let market: TestShop;
let owner: Viewer;
let reception: Viewer;
let driver: Viewer;
let tailor: Viewer;
let foreign: Viewer;
let marketOwner: Viewer;
let marketReception: Viewer;
let abaya: string;

const ABAYA = 36_000;
const DEPOSIT = 10_000;
const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

/** The shop's own words for the confirmation, saved in Setup by the first tests. */
const CONFIRMED = {
  bodyAr: 'أهلاً بك. طلبك {no} مسجل وموعد تسليمه {date}. تابعه من هنا: {link}',
  bodyEn: 'Welcome. Order {no} is in, promised for {date}. Follow it here: {link}',
};

const today = () => riyadhDay(new Date());
const randomMobile = () => `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

async function viewerAs(s: TestShop, role: Role): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, role } }));
  return {
    userId: randomUUID(),
    sessionId: 'test',
    mobile: '+966500000000',
    email: null,
    tenantId: s.tenantId,
    staffId: staff.id,
    role,
    branchId: s.branchId,
    nameAr: staff.nameAr,
    nameEn: null,
    shopNameAr: 'محل',
    shopNameEn: null,
    isDemo: false,
  };
}

interface Person {
  customerId: string;
  profileId: string;
  mobile: string | null;
}

interface CustomerOptions {
  mobile?: string | null;
  channel?: Channel;
  language?: Language;
  consent?: boolean;
}

/** A customer with their measurements: by WhatsApp in Arabic, without consent to offers, unless told otherwise. */
async function newCustomer(s: TestShop, over: CustomerOptions = {}): Promise<Person> {
  const mobile = over.mobile === undefined ? randomMobile() : over.mobile;
  const name = 'فهد القحطاني';
  return withTenant(s.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: {
        name,
        nameKey: name,
        mobile,
        homeBranchId: s.branchId,
        channel: over.channel ?? (mobile ? 'whatsapp' : 'receipt'),
        language: over.language ?? 'ar',
        marketingConsent: over.consent ?? false,
        marketingConsentAt: over.consent ? new Date() : null,
      },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: s.staffId, source: 'body', ...MM } });
    return { customerId: customer.id, profileId: profile.id, mobile };
  });
}

interface Taken extends Person {
  orderId: string;
  /** The order's number as the customer reads it (A-1001) */
  no: string;
}

/** An abaya taken at the counter, with a deposit, promised in a week. */
async function takeOrder(person: Person, over: Partial<NewOrderInput> = {}): Promise<Taken> {
  const result = await createOrder(reception, {
    customerId: person.customerId,
    profileId: person.profileId,
    branchId: shop.branchId,
    source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
    quantity: 1,
    rush: false,
    note: null,
    promisedOn: addDays(today(), 7),
    shownTotal: ABAYA,
    deposit: { amount: DEPOSIT, method: 'cash' },
    fitting: null,
    delivery: null,
    ...over,
  });
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  return { ...person, orderId: result.id, no: orderNumber(result.number) };
}

const messagesOf = (orderId: string) =>
  withTenant(shop.tenantId, (tx) => tx.outboundMessage.findMany({ where: { orderId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));

const messageIn = (s: TestShop, id: string) => withTenant(s.tenantId, (tx) => tx.outboundMessage.findUniqueOrThrow({ where: { id } }));

/** The one message of the order of that kind and status. */
async function theMessage(orderId: string, kind: MessageKind, status: MessageStatus = 'queued'): Promise<OutboundMessage> {
  const found = (await messagesOf(orderId)).filter((m) => m.kind === kind && m.status === status);
  expect(found, `${kind} ${status}`).toHaveLength(1);
  const [m] = found;
  if (!m) throw new Error(`no ${status} ${kind} message`);
  return m;
}

/** The text the customer's number last got, in the development outbox. */
const lastText = async (to: string | null) => (await db().devOutboxMessage.findFirst({ where: { to: to ?? '' }, orderBy: { createdAt: 'desc' } }))?.body;

/** It goes when the rules say for the moment it was made: at once within its hours, else when they open. */
function expectSendTime(kind: Exclude<MessageKind, 'fitting_reminder'>, m: { createdAt: Date; sendAt: Date }) {
  expect(Math.abs(m.sendAt.getTime() - sendTime(kind, m.createdAt).getTime())).toBeLessThan(5_000);
}

/** The message's jobs in the queue: one for each time it was queued to go. */
const jobsOf = (messageId: string) =>
  asOwner(async (client) => {
    const res = await client.query<{ startAfter: Date }>(
      "SELECT start_after AS \"startAfter\" FROM pgboss.job WHERE name = 'messages.send' AND data->>'messageId' = $1 ORDER BY created_on, start_after",
      [messageId],
    );
    return res.rows.map((r) => r.startAfter);
  });

const stageOf = (itemId: string) => withTenant(shop.tenantId, async (tx) => (await tx.orderItem.findUniqueOrThrow({ where: { id: itemId }, select: { stage: true } })).stage);

/** Finishes the order's piece stage by stage, by the owner, until it passes the check: the order is ready. */
async function makeReady(orderId: string): Promise<string> {
  const item = await withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId }, select: { id: true } }));
  for (let i = 0; i < 8; i++) {
    const stage = await stageOf(item.id);
    if (stage === 'ready') return item.id;
    const result = await advancePiece(owner, item.id, stage);
    if (!result.ok) throw new Error(`could not finish ${stage}: ${result.reason}`);
  }
  throw new Error('never ready');
}

const pickupCodeOf = (orderId: string) => withTenant(shop.tenantId, async (tx) => (await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { pickupCode: true } })).pickupCode);

/** The customer as the customer form would save them, with changes. */
async function customerInput(s: TestShop, customerId: string, over: Partial<CustomerInput>): Promise<CustomerInput> {
  const c = await withTenant(s.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: customerId } }));
  return {
    name: c.name,
    mobile: c.mobile,
    homeBranchId: c.homeBranchId,
    vip: c.vip,
    channel: c.channel,
    language: c.language,
    marketingConsent: c.marketingConsent,
    notes: c.notes,
    isCompany: c.isCompany,
    vatNumber: c.vatNumber,
    poNumber: c.poNumber,
    address: c.address,
    ...over,
  };
}

/** Providers that fail, to see what the sender does. */
const busy: MessageProvider = { name: 'test', send: async () => ({ ok: false, error: 'busy line', retry: true }) };
const refused: MessageProvider = { name: 'test', send: async () => ({ ok: false, error: 'number not on WhatsApp', retry: false }) };
const broken: MessageProvider = {
  name: 'test',
  send: async () => {
    throw new Error('connection reset');
  },
};

beforeAll(async () => {
  [shop, other, market] = [await createShop('MSG1'), await createShop('MSG2'), await createShop('MSG3')];
  [owner, reception, driver, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'driver'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
  [marketOwner, marketReception] = [await viewerAs(market, 'owner'), await viewerAs(market, 'reception')];
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  abaya = garment.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId, market.tenantId]);
});

describe('the shop’s templates (Setup)', () => {
  it('start with the prototype’s wording, switched on, and only the owner sees them', async () => {
    const setup = await getMessageSetup(owner);
    expect(setup.service.map((s) => s.key)).toEqual([...SERVICE_KEYS]);
    expect(setup.service.find((s) => s.key === 'confirmed')).toEqual({ key: 'confirmed', ...DEFAULT_TEMPLATES.confirmed, enabled: true });
    // The test shop has words of its own for the ready message (tests/db/helpers.ts).
    expect(setup.service.find((s) => s.key === 'ready')).toMatchObject({ bodyAr: 'طلبك {no} جاهز.', bodyEn: 'Order {no} is ready.', enabled: true });
    expect(setup).toMatchObject({ marketing: [], reminderTime: DEFAULT_REMINDER_TIME, audience: 0, failed: 0, exampleBranch: { nameAr: 'فرع MSG1', nameEn: null } });
    await expect(getMessageSetup(reception)).rejects.toThrow(PermissionError);
  });

  it('keep the values each message needs, in both languages', async () => {
    const ready = { bodyAr: 'طلبك {no} جاهز. المتبقي {balance}.', bodyEn: 'Order {no} is ready. Code {code}, balance {balance}.' };
    expect(await saveServiceTemplate(owner, 'ready', ready)).toEqual({ ok: false, reason: 'invalid', problems: { bodyAr: { kind: 'missing', name: 'code' } } });
    const delayed = { bodyAr: 'طلبك {no} يحتاج حتى {date}. رمزك {code}', bodyEn: 'Order {no} needs until {dat}.' };
    expect(await saveServiceTemplate(owner, 'delayed', delayed)).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { bodyAr: { kind: 'unknown', name: 'code' }, bodyEn: { kind: 'unknown', name: 'dat' } },
    });
    expect(await saveServiceTemplate(owner, 'marketing', CONFIRMED)).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveServiceTemplate(owner, 'approval', CONFIRMED)).toEqual({ ok: false, reason: 'notFound' });
    await expect(saveServiceTemplate(reception, 'confirmed', CONFIRMED)).rejects.toThrow(PermissionError);

    expect(await saveServiceTemplate(owner, 'confirmed', { bodyAr: `  ${CONFIRMED.bodyAr}  `, bodyEn: CONFIRMED.bodyEn })).toEqual({ ok: true, changed: true });
    expect(await saveServiceTemplate(owner, 'confirmed', CONFIRMED)).toEqual({ ok: true, changed: false });
    // Back to the prototype's wording for the ready message, which tells the pickup code and the balance (rule 9).
    expect(await saveServiceTemplate(owner, 'ready', DEFAULT_TEMPLATES.ready)).toEqual({ ok: true, changed: true });

    const setup = await getMessageSetup(owner);
    expect(setup.service.find((s) => s.key === 'confirmed')).toMatchObject({ ...CONFIRMED, nameAr: DEFAULT_TEMPLATES.confirmed.nameAr, enabled: true });
    const changes = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'message_template.changed' }, orderBy: { at: 'asc' } }));
    expect(changes.map((a) => [a.actorId, (a.after as { key: string }).key])).toEqual([
      [owner.staffId, 'confirmed'],
      [owner.staffId, 'ready'],
    ]);
  });

  it('a message switched off doesn’t go, and stops those waiting; the order page can still send the link', async () => {
    const waiting = await takeOrder(await newCustomer(shop));
    const confirmation = await theMessage(waiting.orderId, 'confirmed');
    expect(await setTemplateEnabled(owner, 'nope', false)).toEqual({ ok: false, reason: 'notFound' });
    expect(await setTemplateEnabled(owner, 'confirmed', 'false' as unknown as boolean)).toEqual({ ok: false, reason: 'notFound' });
    await expect(setTemplateEnabled(reception, 'confirmed', false)).rejects.toThrow(PermissionError);

    const off = await setTemplateEnabled(owner, 'confirmed', false);
    expect(off).toMatchObject({ ok: true, changed: true });
    expect(off.ok && off.stopped).toBeGreaterThanOrEqual(1);
    expect(await messageIn(shop, confirmation.id)).toMatchObject({ status: 'cancelled', note: 'off' });
    expect(await setTemplateEnabled(owner, 'confirmed', false)).toEqual({ ok: true, changed: false, stopped: 0, byHand: false });
    expect((await getMessageSetup(owner)).service.find((s) => s.key === 'confirmed')?.enabled).toBe(false);

    const quiet = await takeOrder(await newCustomer(shop));
    expect(await messagesOf(quiet.orderId)).toEqual([]);
    // Asked for at the counter, it goes all the same.
    expect(await sendOrderLink(reception, quiet.orderId)).toEqual({ ok: true, kind: 'confirmed', byHand: false });
    expect(await theMessage(quiet.orderId, 'confirmed')).toMatchObject({ createdById: reception.staffId, orderLinkId: expect.any(String) });

    expect(await setTemplateEnabled(owner, 'confirmed', true)).toEqual({ ok: true, changed: true, stopped: 0, byHand: false });
    const audits = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: { in: ['message_template.off', 'message_template.on'] } }, orderBy: { at: 'asc' } }));
    expect(audits.map((a) => a.action)).toEqual(['message_template.off', 'message_template.on']);
  });
});

describe('an order’s messages', () => {
  it('the confirmation: in the customer’s language, in the shop’s words, with the order’s link', async () => {
    const o = await takeOrder(await newCustomer(shop));
    const m = await theMessage(o.orderId, 'confirmed');
    const promised = addDays(today(), 7);
    expect(m).toMatchObject({
      customerId: o.customerId,
      channel: 'whatsapp',
      to: o.mobile,
      language: 'ar',
      body: fillTemplate(CONFIRMED.bodyAr, { no: o.no, date: formatDay(promised, 'ar') }),
      attempts: 0,
      createdById: reception.staffId,
    });
    expectSendTime('confirmed', m);
    expect(m.sendAt.getTime() - m.createdAt.getTime()).toBeLessThan(5_000);
    // The link's token isn't kept anywhere: it is made again from the link when the message goes.
    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findUniqueOrThrow({ where: { id: m.orderLinkId ?? '' } }));
    expect(link.tokenHash).toBe(linkHashFor('order', link.id));
    expect(link.expiresAt).toEqual(orderLinkExpiry(m.createdAt, promised));
    expect(m.body).not.toContain(linkToken('order', link.id));
    expect(await jobsOf(m.id)).toEqual([m.sendAt]);

    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('sent');
    const url = linkUrl('order', linkToken('order', link.id));
    expect(await lastText(o.mobile)).toBe(`محل MSG1: ${fillTemplate(CONFIRMED.bodyAr, { no: o.no, date: formatDay(promised, 'ar'), link: url })}`);
    const sent = await messageIn(shop, m.id);
    const row = await db().devOutboxMessage.findFirstOrThrow({ where: { to: o.mobile ?? '' }, orderBy: { createdAt: 'desc' } });
    expect(sent).toMatchObject({ status: 'sent', attempts: 1, provider: 'dev', providerRef: row.id, note: null, sentAt: expect.any(Date) });
    // Sent once: the job run again finds nothing to do.
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('skipped');
    expect(await dispatchMessage(shop.tenantId, randomUUID())).toBe('skipped');
    expect(await dispatchMessage(shop.tenantId, 'nope')).toBe('skipped');
  });

  it('a customer who reads English gets English, under the shop’s English name', async () => {
    const o = await takeOrder(await newCustomer(shop, { language: 'en', channel: 'sms' }));
    const m = await theMessage(o.orderId, 'confirmed');
    const date = formatDay(addDays(today(), 7), 'en');
    expect(m).toMatchObject({ channel: 'sms', language: 'en', body: fillTemplate(CONFIRMED.bodyEn, { no: o.no, date }) });
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('sent');
    expect(await lastText(o.mobile)).toBe(`Shop MSG1: ${fillTemplate(CONFIRMED.bodyEn, { no: o.no, date, link: linkUrl('order', linkToken('order', m.orderLinkId ?? '')) })}`);
  });

  it('a later promised date tells the customer of the delay; an earlier one stops the message', async () => {
    const o = await takeOrder(await newCustomer(shop));
    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 10))).toEqual({ ok: true });
    const first = await theMessage(o.orderId, 'delayed');
    expect(first.body).toBe(fillTemplate(DEFAULT_TEMPLATES.delayed.bodyAr, { no: o.no, date: formatDay(addDays(today(), 10), 'ar') }));
    expectSendTime('delayed', first);

    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 12))).toEqual({ ok: true });
    expect(await messageIn(shop, first.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    expect((await theMessage(o.orderId, 'delayed')).body).toContain(formatDay(addDays(today(), 12), 'ar'));
    // The link the confirmation carries lasts past the new date.
    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findFirstOrThrow({ where: { orderId: o.orderId } }));
    expect(link.expiresAt.getTime()).toBeGreaterThanOrEqual(orderLinkExpiry(new Date(), addDays(today(), 12)).getTime() - 60_000);

    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 9))).toEqual({ ok: true });
    expect((await messagesOf(o.orderId)).filter((m) => m.kind === 'delayed').map((m) => [m.status, m.note])).toEqual([
      ['cancelled', 'outdated'],
      ['cancelled', 'outdated'],
    ]);
  });

  it('the fitting reminder: the day before at the shop’s time; moved, and stopped, with the fitting', async () => {
    expect(await saveReminderTime(owner, '18:15')).toEqual({ ok: false });
    expect(await saveReminderTime(owner, '18:30')).toEqual({ ok: true, changed: true, byHand: false });
    expect(await saveReminderTime(owner, '18:30')).toEqual({ ok: true, changed: false, byHand: false });
    await expect(saveReminderTime(reception, '19:00')).rejects.toThrow(PermissionError);
    expect((await getMessageSetup(owner)).reminderTime).toBe('18:30');

    const o = await takeOrder(await newCustomer(shop));
    expect(await bookFitting(reception, o.orderId, addDays(today(), 3), '17:00')).toEqual({ ok: true });
    const first = await theMessage(o.orderId, 'fitting_reminder');
    expect(first).toMatchObject({
      fittingId: expect.any(String),
      sendAt: riyadhMoment(addDays(today(), 2), '18:30'),
      body: fillTemplate(DEFAULT_TEMPLATES.fitting_reminder.bodyAr, { no: o.no, date: formatDay(addDays(today(), 3), 'ar'), time: formatTime('17:00', 'ar'), branch: 'فرع MSG1' }),
    });
    expect(await jobsOf(first.id)).toEqual([first.sendAt]);

    expect(await bookFitting(reception, o.orderId, addDays(today(), 4), '19:00')).toEqual({ ok: true });
    expect(await messageIn(shop, first.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    const moved = await theMessage(o.orderId, 'fitting_reminder');
    expect(moved.sendAt).toEqual(riyadhMoment(addDays(today(), 3), '18:30'));
    expect(moved.body).toContain(formatTime('19:00', 'ar'));

    expect(await closeFitting(reception, o.orderId, 'cancelled')).toEqual({ ok: true });
    expect(await messageIn(shop, moved.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });

    // A fitting booked with the order has its reminder too; it goes only while the fitting is booked.
    const p = await takeOrder(await newCustomer(shop), { fitting: { day: addDays(today(), 2), time: '20:00' } });
    const reminder = await theMessage(p.orderId, 'fitting_reminder');
    expect(reminder.sendAt).toEqual(riyadhMoment(addDays(today(), 1), '18:30'));
    await withTenant(shop.tenantId, (tx) => tx.fitting.updateMany({ where: { orderId: p.orderId }, data: { status: 'done' } }));
    expect(await dispatchMessage(shop.tenantId, reminder.id)).toBe('cancelled');
    expect(await messageIn(shop, reminder.id)).toMatchObject({ status: 'cancelled', note: 'outdated', attempts: 0 });

    expect(await saveReminderTime(owner, DEFAULT_REMINDER_TIME)).toEqual({ ok: true, changed: true, byHand: false });
  });

  it('ready: with the pickup code and the balance, once the piece passes the check (rule 9); the thank-you carries the receipt', async () => {
    const o = await takeOrder(await newCustomer(shop));
    const confirmation = await theMessage(o.orderId, 'confirmed');
    expect(await dispatchMessage(shop.tenantId, confirmation.id)).toBe('sent');
    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 9))).toEqual({ ok: true });
    const delayed = await theMessage(o.orderId, 'delayed');
    const itemId = await makeReady(o.orderId);
    const code = await pickupCodeOf(o.orderId);
    const first = await theMessage(o.orderId, 'ready');
    expect(first).toMatchObject({ body: fillTemplate(DEFAULT_TEMPLATES.ready.bodyAr, { no: o.no, code, balance: formatMoney(ABAYA - DEPOSIT, 'ar') }), orderLinkId: null, createdById: owner.staffId });
    expectSendTime('ready', first);

    // The piece goes back a stage: the message waiting no longer says what's true.
    expect(await movePieceBack(owner, itemId, 'ready')).toMatchObject({ ok: true });
    expect(await messageIn(shop, first.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    expect(await advancePiece(owner, itemId, await stageOf(itemId))).toMatchObject({ ok: true, stage: 'ready' });
    const again = await theMessage(o.orderId, 'ready');

    // The sender checks again as it goes: a piece moved back without the service stops it too.
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: o.orderId }, data: { stage: 'qc' } }));
    expect(await dispatchMessage(shop.tenantId, again.id)).toBe('cancelled');
    expect(await messageIn(shop, again.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: o.orderId }, data: { stage: 'ready' } }));

    // A delay still waiting when the customer takes the order no longer applies; the thank-you goes, with the same link.
    expect(await handOver(reception, o.orderId, { code, paid: ABAYA - DEPOSIT, method: 'cash', owe: false })).toMatchObject({ ok: true, receipt: 'queued' });
    expect(await messageIn(shop, delayed.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    const thanks = await theMessage(o.orderId, 'delivered');
    expect(thanks).toMatchObject({ orderLinkId: confirmation.orderLinkId, body: DEFAULT_TEMPLATES.delivered.bodyAr });
    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findUniqueOrThrow({ where: { id: thanks.orderLinkId ?? '' } }));
    expect(link.expiresAt.getTime()).toBeGreaterThanOrEqual(receiptLinkExpiry(thanks.createdAt).getTime() - 5_000);
    expect(await dispatchMessage(shop.tenantId, thanks.id)).toBe('sent');
    expect(await lastText(o.mobile)).toBe(`محل MSG1: ${fillTemplate(DEFAULT_TEMPLATES.delivered.bodyAr, { link: linkUrl('order', linkToken('order', link.id)) })}`);
  });

  it('a customer without a number, or who takes the printed receipt only, gets none', async () => {
    const nobody = await takeOrder(await newCustomer(shop, { mobile: null }));
    const paper = await takeOrder(await newCustomer(shop, { channel: 'receipt' }));
    for (const o of [nobody, paper]) {
      await makeReady(o.orderId);
      expect(await handOver(reception, o.orderId, { code: await pickupCodeOf(o.orderId), paid: ABAYA - DEPOSIT, method: 'cash', owe: false })).toMatchObject({ ok: true, receipt: 'none' });
      expect(await messagesOf(o.orderId)).toEqual([]);
    }
    expect(await sendOrderLink(reception, nobody.orderId)).toEqual({ ok: false, reason: 'noMobile' });
    expect(await sendOrderLink(reception, paper.orderId)).toEqual({ ok: false, reason: 'noMessages' });
  });
});

describe('the customer’s changes', () => {
  it('stop the messages waiting for a customer who can no longer get them', async () => {
    const paper = await takeOrder(await newCustomer(shop));
    const toPaper = await theMessage(paper.orderId, 'confirmed');
    expect(await saveCustomer(reception, paper.customerId, await customerInput(shop, paper.customerId, { channel: 'receipt' }))).toMatchObject({ ok: true });
    expect(await messageIn(shop, toPaper.id)).toMatchObject({ status: 'cancelled', note: 'printedReceipt' });

    const gone = await takeOrder(await newCustomer(shop));
    const toGone = await theMessage(gone.orderId, 'confirmed');
    expect(await saveCustomer(reception, gone.customerId, await customerInput(shop, gone.customerId, { mobile: null }))).toMatchObject({ ok: true });
    expect(await messageIn(shop, toGone.id)).toMatchObject({ status: 'cancelled', note: 'noMobile' });

    // A message waiting keeps the language it was written in.
    const switched = await takeOrder(await newCustomer(shop));
    const toSwitched = await theMessage(switched.orderId, 'confirmed');
    expect(await saveCustomer(reception, switched.customerId, await customerInput(shop, switched.customerId, { language: 'en' }))).toMatchObject({ ok: true });
    expect(await messageIn(shop, toSwitched.id)).toMatchObject({ status: 'queued', language: 'ar', body: toSwitched.body });
    expect(await dispatchMessage(shop.tenantId, toSwitched.id)).toBe('sent');
    expect(await lastText(switched.mobile)).toMatch(/^محل MSG1: أهلاً بك\./);
  });

  it('withdrawn consent stops the offers waiting, at the counter as by the link', async () => {
    const fan = await newCustomer(shop, { consent: true });
    const offer = await saveMarketingTemplate(owner, null, { nameAr: 'عرض', nameEn: '', bodyAr: 'خصم 10% هذا الأسبوع.', bodyEn: '10% off this week.' });
    if (!offer.ok || !('id' in offer)) throw new Error(JSON.stringify(offer));
    expect(await sendMarketing(owner, offer.id)).toMatchObject({ ok: true, count: 1 });
    const waiting = await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findFirstOrThrow({ where: { customerId: fan.customerId, kind: 'marketing' } }));
    expect(waiting.status).toBe('queued');
    expect(await saveCustomer(reception, fan.customerId, await customerInput(shop, fan.customerId, { marketingConsent: false }))).toMatchObject({ ok: true });
    expect(await messageIn(shop, waiting.id)).toMatchObject({ status: 'cancelled', note: 'optedOut' });
    expect(await deleteMarketingTemplate(owner, offer.id)).toEqual({ ok: true, stopped: 0 });
  });
});

describe('marketing (rule 12)', () => {
  const EID = { nameAr: 'عرض العيد', nameEn: 'Eid offer', bodyAr: 'خصم 10% على التفصيل حتى نهاية الشهر.', bodyEn: '10% off tailoring until the end of the month.' };
  let eid: string;
  let fanAr: Person;
  let fanEn: Person;

  it('a marketing message says what it says: a name, and no values', async () => {
    expect(await saveMarketingTemplate(marketOwner, null, { ...EID, nameAr: ' ', bodyAr: 'خصم على طلبك {no}' })).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { nameAr: { kind: 'name', problem: 'empty' }, bodyAr: { kind: 'unknown', name: 'no' } },
    });
    expect(await saveMarketingTemplate(marketOwner, 'nope', EID)).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveMarketingTemplate(marketOwner, randomUUID(), EID)).toEqual({ ok: false, reason: 'notFound' });
    await expect(saveMarketingTemplate(marketReception, null, EID)).rejects.toThrow(PermissionError);

    const made = await saveMarketingTemplate(marketOwner, null, { ...EID, bodyEn: 'Eid offer.' });
    if (!made.ok || !('id' in made)) throw new Error(JSON.stringify(made));
    eid = made.id;
    expect(await saveMarketingTemplate(marketOwner, eid, EID)).toEqual({ ok: true, id: eid, changed: true });
    expect(await saveMarketingTemplate(marketOwner, eid, EID)).toEqual({ ok: true, id: eid, changed: false });
    expect((await getMessageSetup(marketOwner)).marketing).toEqual([{ id: eid, ...EID, lastSent: null, waiting: 0 }]);
    // Only the shop's owner sends it, and only to someone.
    expect(await sendMarketing(marketOwner, eid)).toEqual({ ok: false, reason: 'nobody' });
    await expect(sendMarketing(marketReception, eid)).rejects.toThrow(PermissionError);
    expect(await sendMarketing(marketOwner, randomUUID())).toEqual({ ok: false, reason: 'notFound' });
  });

  it('goes only to customers who agreed and can get messages, in their language, once a day', async () => {
    fanAr = await newCustomer(market, { consent: true });
    fanEn = await newCustomer(market, { consent: true, language: 'en', channel: 'sms' });
    await newCustomer(market);
    await newCustomer(market, { consent: true, channel: 'receipt' });
    await newCustomer(market, { consent: true, mobile: null, channel: 'whatsapp' });
    const deleted = await newCustomer(market, { consent: true });
    await withTenant(market.tenantId, (tx) => tx.customer.update({ where: { id: deleted.customerId }, data: { deletedAt: new Date() } }));
    expect((await getMessageSetup(marketOwner)).audience).toBe(2);

    const sent = await sendMarketing(marketOwner, eid);
    expect(sent).toMatchObject({ ok: true, count: 2 });
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(Math.abs(sent.sendAt.getTime() - sendTime('marketing', new Date()).getTime())).toBeLessThan(10_000);
    const rows = await withTenant(market.tenantId, (tx) => tx.outboundMessage.findMany({ where: { templateId: eid }, orderBy: { createdAt: 'asc' } }));
    expect(new Set(rows.map((m) => m.customerId))).toEqual(new Set([fanAr.customerId, fanEn.customerId]));
    expect(new Set(rows.map((m) => m.batchId)).size).toBe(1);
    for (const m of rows) {
      const fan = m.customerId === fanAr.customerId ? fanAr : fanEn;
      expect(m).toMatchObject({ kind: 'marketing', status: 'queued', to: fan.mobile, sendAt: sent.sendAt, createdById: marketOwner.staffId, orderId: null });
      expect(m.body).toBe(fan === fanAr ? EID.bodyAr : EID.bodyEn);
      expect(m.channel).toBe(fan === fanAr ? 'whatsapp' : 'sms');
      expect(m.optOutHash).toBe(linkHashFor('optOut', m.id));
    }
    expect(await sendMarketing(marketOwner, eid)).toEqual({ ok: false, reason: 'tooSoon', hours: 24 });
    // One offer a day for the shop, whichever offer it is.
    const other = await saveMarketingTemplate(marketOwner, null, { ...EID, nameAr: 'عرض آخر', nameEn: 'Another offer' });
    if (!other.ok || !('id' in other)) throw new Error('not saved');
    expect(await sendMarketing(marketOwner, other.id)).toEqual({ ok: false, reason: 'tooSoon', hours: 24 });
    expect(await deleteMarketingTemplate(marketOwner, other.id)).toEqual({ ok: true, stopped: 0 });
    const [audit] = await withTenant(market.tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'marketing.sent' } }));
    expect(audit).toMatchObject({ actorId: marketOwner.staffId, entityId: eid, after: { batchId: rows[0]?.batchId, count: 2 } });
    expect((await getMessageSetup(marketOwner)).marketing[0]).toMatchObject({ lastSent: { at: rows.at(-1)?.createdAt, count: 2 }, waiting: 2 });

    expect(await sendQueued(market.tenantId)).toEqual(['sent', 'sent']);
    expect((await getMessageSetup(marketOwner)).marketing[0]?.waiting).toBe(0);
    for (const m of rows) {
      const stop = linkUrl('optOut', linkToken('optOut', m.id));
      const fan = m.customerId === fanAr.customerId ? fanAr : fanEn;
      expect(await lastText(fan.mobile)).toBe(fan === fanAr ? `محل MSG3: ${EID.bodyAr}\nلإيقاف العروض: ${stop}` : `Shop MSG3: ${EID.bodyEn}\nTo stop offers: ${stop}`);
    }
  });

  it('an offer deleted before it went goes to nobody, and the day’s one offer is still there to send (decision 356)', async () => {
    const pop = await createShop('MSG4');
    try {
      const popOwner = await viewerAs(pop, 'owner');
      const popReception = await viewerAs(pop, 'reception');
      await newCustomer(pop, { consent: true });
      await newCustomer(pop, { consent: true, language: 'en' });
      const make = async (nameAr: string) => {
        const made = await saveMarketingTemplate(popOwner, null, { ...EID, nameAr });
        if (!made.ok || !('id' in made)) throw new Error(JSON.stringify(made));
        return made.id;
      };
      const wrong = await make('عرض بسعر خاطئ');
      expect(await sendMarketing(popOwner, wrong)).toMatchObject({ ok: true, count: 2 });
      await expect(deleteMarketingTemplate(popReception, wrong)).rejects.toThrow(PermissionError);
      expect(await deleteMarketingTemplate(popOwner, wrong)).toEqual({ ok: true, stopped: 2 });
      expect(await deleteMarketingTemplate(popOwner, wrong)).toEqual({ ok: false });
      expect(await sendQueued(pop.tenantId)).toEqual([]);
      const rows = await withTenant(pop.tenantId, (tx) => tx.outboundMessage.findMany({ where: { templateId: wrong }, select: { status: true, note: true } }));
      expect(rows).toEqual([
        { status: 'cancelled', note: 'stopped' },
        { status: 'cancelled', note: 'stopped' },
      ]);

      // It reached nobody, so the right one can go today; one sent halfway counts for those it reached.
      const right = await make('عرض بالسعر الصحيح');
      expect(await sendMarketing(popOwner, right)).toMatchObject({ ok: true, count: 2 });
      const [first] = await withTenant(pop.tenantId, (tx) => tx.outboundMessage.findMany({ where: { templateId: right }, orderBy: { id: 'asc' }, select: { id: true } }));
      expect(await stopMessage(popOwner, first?.id ?? '')).toMatchObject({ ok: true });
      expect((await getMessageSetup(popOwner)).marketing).toMatchObject([{ id: right, lastSent: { count: 1 }, waiting: 1 }]);
      expect(await sendMarketing(popOwner, right)).toMatchObject({ ok: false, reason: 'tooSoon' });
    } finally {
      await dropShops([pop.tenantId]);
    }
  });

  it('the link stops offers: opening it changes nothing; stopping withdraws consent and the offers waiting', async () => {
    const token = /\/o\/([A-Za-z0-9_-]{43})$/.exec((await lastText(fanAr.mobile)) ?? '')?.[1] ?? '';
    expect(linkHash(token)).toBeTruthy();
    const page = { shop: { nameAr: 'محل MSG3', nameEn: 'Shop MSG3', hasLogo: false, isDemo: false }, phone: null };
    expect(await openOptOut(token)).toEqual({ ...page, subscribed: true });
    const consent = () => withTenant(market.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: fanAr.customerId }, select: { marketingConsent: true, marketingConsentAt: true } }));
    expect((await consent()).marketingConsent).toBe(true);

    // A day later, a second offer, waiting for both.
    await asOwner((c) => c.query("UPDATE outbound_messages SET created_at = created_at - interval '25 hours' WHERE tenant_id = $1 AND kind = 'marketing'", [market.tenantId]));
    const next = await saveMarketingTemplate(marketOwner, null, { nameAr: 'عرض الصيف', nameEn: '', bodyAr: 'أقمشة الصيف وصلت.', bodyEn: 'Summer cloth is in.' });
    if (!next.ok || !('id' in next)) throw new Error(JSON.stringify(next));
    expect(await sendMarketing(marketOwner, next.id)).toMatchObject({ ok: true, count: 2 });
    const waiting = await withTenant(market.tenantId, (tx) => tx.outboundMessage.findMany({ where: { templateId: next.id } }));

    const before = Date.now();
    expect(await optOut(token)).toBe(true);
    const after = await consent();
    expect(after.marketingConsent).toBe(false);
    expect(after.marketingConsentAt?.getTime()).toBeGreaterThanOrEqual(before - 1_000);
    for (const m of waiting) {
      expect(await messageIn(market, m.id)).toMatchObject(m.customerId === fanAr.customerId ? { status: 'cancelled', note: 'optedOut' } : { status: 'queued' });
    }
    expect(await optOut(token)).toBe(true);
    const stops = await withTenant(market.tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'customer.marketing_stopped' } }));
    expect(stops).toEqual([expect.objectContaining({ actorId: null, entityId: fanAr.customerId, after: { marketingConsent: false, via: 'link' } })]);
    expect(await openOptOut(token)).toEqual({ ...page, subscribed: false });

    for (const bad of ['', 'short', 'x'.repeat(43), linkToken('order', randomUUID())]) {
      expect(await openOptOut(bad)).toBeNull();
      expect(await optOut(bad)).toBe(false);
    }

    // The sender checks consent again as each offer goes.
    const toEn = waiting.find((m) => m.customerId === fanEn.customerId);
    await withTenant(market.tenantId, (tx) => tx.customer.update({ where: { id: fanEn.customerId }, data: { marketingConsent: false } }));
    expect(await dispatchMessage(market.tenantId, toEn?.id ?? '')).toBe('cancelled');
    expect(await messageIn(market, toEn?.id ?? '')).toMatchObject({ status: 'cancelled', note: 'optedOut' });
  });

  it('a marketing message deleted from Setup stays in the outbox, as sent', async () => {
    await expect(deleteMarketingTemplate(marketReception, eid)).rejects.toThrow(PermissionError);
    expect(await deleteMarketingTemplate(marketOwner, eid)).toEqual({ ok: true, stopped: 0 });
    expect(await deleteMarketingTemplate(marketOwner, eid)).toEqual({ ok: false });
    expect(await deleteMarketingTemplate(marketOwner, 'nope')).toEqual({ ok: false });
    const rows = (await outbox(marketOwner, 'all')).rows.filter((r) => r.kind === 'marketing' && r.status === 'sent');
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.templateName)).toEqual([null, null]);
    expect((await getMessageSetup(marketOwner)).marketing.map((t) => t.nameAr)).toEqual(['عرض الصيف']);
  });
});

describe('sending', () => {
  it('a message whose link was stopped, or whose order was cancelled, doesn’t go', async () => {
    const stopped = await takeOrder(await newCustomer(shop));
    const toStopped = await theMessage(stopped.orderId, 'confirmed');
    expect(await stopReceipt(reception, stopped.orderId)).toEqual({ ok: true });
    expect(await dispatchMessage(shop.tenantId, toStopped.id)).toBe('cancelled');
    expect(await messageIn(shop, toStopped.id)).toMatchObject({ status: 'cancelled', note: 'linkClosed', attempts: 0 });

    const cancelled = await takeOrder(await newCustomer(shop), { deposit: null });
    const toCancelled = await theMessage(cancelled.orderId, 'confirmed');
    expect(await cancelOrder(reception, cancelled.orderId, { reason: 'العميل ألغى', refund: null })).toMatchObject({ ok: true });
    expect(await messageIn(shop, toCancelled.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });
    expect(await dispatchMessage(shop.tenantId, toCancelled.id)).toBe('skipped');
  });

  it('tries again after a passing failure, waiting longer each time, then gives up for the outbox', async () => {
    const o = await takeOrder(await newCustomer(shop));
    const m = await theMessage(o.orderId, 'confirmed');
    for (const [attempts, wait] of [
      [1, 60],
      [2, 300],
      [3, 1800],
    ] as const) {
      const before = Date.now();
      expect(await dispatchMessage(shop.tenantId, m.id, busy)).toBe('retry');
      const after = await messageIn(shop, m.id);
      expect(after).toMatchObject({ status: 'queued', attempts, note: 'busy line' });
      expect(after.sendAt.getTime()).toBeGreaterThanOrEqual(before + wait * 1000);
      expect(after.sendAt.getTime()).toBeLessThanOrEqual(Date.now() + wait * 1000);
      expect((await jobsOf(m.id)).at(-1)).toEqual(after.sendAt);
    }
    expect(await dispatchMessage(shop.tenantId, m.id, busy)).toBe('failed');
    expect(await messageIn(shop, m.id)).toMatchObject({ status: 'failed', attempts: 4, note: 'busy line', provider: 'test', sentAt: null });
    expect(await jobsOf(m.id)).toHaveLength(4);
    expect((await getMessageSetup(owner)).failed).toBeGreaterThanOrEqual(1);

    // Try again: now, its tries starting over.
    const again = await retryMessage(owner, m.id);
    expect(again).toEqual({ ok: true, sendAt: expect.any(Date), byHand: false });
    expect(await messageIn(shop, m.id)).toMatchObject({ status: 'queued', attempts: 0, note: null });
    expect(await jobsOf(m.id)).toHaveLength(5);
    expect(await retryMessage(owner, m.id)).toEqual({ ok: false, reason: 'changed' });
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('sent');
    expect(await messageIn(shop, m.id)).toMatchObject({ status: 'sent', attempts: 1, provider: 'dev', note: null });
  });

  it('a lasting failure fails at once; an error thrown counts as passing', async () => {
    const refusedOrder = await takeOrder(await newCustomer(shop));
    const toRefuse = await theMessage(refusedOrder.orderId, 'confirmed');
    expect(await dispatchMessage(shop.tenantId, toRefuse.id, refused)).toBe('failed');
    expect(await messageIn(shop, toRefuse.id)).toMatchObject({ status: 'failed', attempts: 1, note: 'number not on WhatsApp' });

    const brokenOrder = await takeOrder(await newCustomer(shop));
    const toBreak = await theMessage(brokenOrder.orderId, 'confirmed');
    expect(await dispatchMessage(shop.tenantId, toBreak.id, broken)).toBe('retry');
    expect(await messageIn(shop, toBreak.id)).toMatchObject({ status: 'queued', attempts: 1, note: 'connection reset' });
  });

  it('a message caught while sending: another sender waits; after two minutes nobody can tell, and it fails', async () => {
    const o = await takeOrder(await newCustomer(shop));
    const m = await theMessage(o.orderId, 'confirmed');
    await withTenant(shop.tenantId, (tx) => tx.outboundMessage.update({ where: { id: m.id }, data: { status: 'sending', attempts: 1 } }));
    await expect(dispatchMessage(shop.tenantId, m.id)).rejects.toThrow(MessageBusyError);
    await withTenant(shop.tenantId, (tx) => tx.$executeRaw`UPDATE outbound_messages SET updated_at = now() - interval '5 minutes' WHERE id = ${m.id}::uuid`);
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('failed');
    expect(await messageIn(shop, m.id)).toMatchObject({ status: 'failed', note: 'interrupted', attempts: 1 });
  });

  it('keeps the provider’s reports: delivered, or not delivered after all', async () => {
    const sentIds: string[] = [];
    for (let i = 0; i < 2; i++) {
      const o = await takeOrder(await newCustomer(shop));
      const m = await theMessage(o.orderId, 'confirmed');
      expect(await dispatchMessage(shop.tenantId, m.id)).toBe('sent');
      sentIds.push(m.id);
    }
    const ref = (await messageIn(shop, sentIds[0] ?? '')).providerRef ?? '';
    const ref2 = (await messageIn(shop, sentIds[1] ?? '')).providerRef ?? '';

    expect(await recordReport('dev', ref, 'delivered')).toBe(true);
    expect(await messageIn(shop, sentIds[0] ?? '')).toMatchObject({ status: 'delivered', deliveredAt: expect.any(Date), note: null });
    expect(await recordReport('dev', ref, 'delivered')).toBe(false);
    expect(await recordReport('dev', ref, 'failed')).toBe(false);
    expect(await recordReport('another', ref, 'delivered')).toBe(false);
    expect(await recordReport('dev', randomUUID(), 'delivered')).toBe(false);
    expect(await recordReport('dev', '', 'delivered')).toBe(false);

    expect(await recordReport('dev', ref2, 'failed')).toBe(true);
    expect(await messageIn(shop, sentIds[1] ?? '')).toMatchObject({ status: 'failed', note: 'notDelivered', deliveredAt: null });
    // A late report that it arrived after all.
    expect(await recordReport('dev', ref2, 'delivered')).toBe(true);
    expect(await messageIn(shop, sentIds[1] ?? '')).toMatchObject({ status: 'delivered', note: null });

    const statuses = await devOutboxStatuses([ref, ref2, randomUUID()]);
    expect([...statuses.entries()]).toEqual([
      [ref, 'delivered'],
      [ref2, 'delivered'],
    ]);
  });
});

describe('the outbox', () => {
  it('lists the shop’s messages, newest first, with how many wait and failed: the owner’s alone', async () => {
    const view = await outbox(owner, 'all');
    const all = await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }));
    expect(view.rows.map((r) => r.id)).toEqual(all.map((m) => m.id));
    expect(view.counts).toEqual({
      all: all.length,
      waiting: all.filter((m) => m.status === 'queued' || m.status === 'sending').length,
      failed: all.filter((m) => m.status === 'failed').length,
    });
    expect(view.more).toBe(false);
    const confirmation = view.rows.find((r) => r.kind === 'confirmed' && r.order);
    expect(confirmation).toMatchObject({ customer: { name: 'فهد القحطاني', deleted: false }, order: { id: expect.any(String), number: expect.any(Number) }, design: null });
    expect(confirmation?.toTail).toMatch(/^\d{4}$/);
    expect(confirmation).not.toHaveProperty('to');

    const failed = await outbox(owner, 'failed');
    expect(failed.rows.length).toBe(view.counts.failed);
    expect(failed.rows.every((r) => r.status === 'failed')).toBe(true);
    expect((await outbox(owner, 'waiting')).rows.every((r) => r.status === 'queued' || r.status === 'sending')).toBe(true);

    await expect(outbox(reception, 'all')).rejects.toThrow(PermissionError);
    const theirs = await outbox(foreign, 'all');
    expect(theirs.rows.some((r) => all.some((m) => m.id === r.id))).toBe(false);
  });

  it('the counter tries again or stops an order’s own messages from its page, and no other', async () => {
    const mine = await takeOrder(await newCustomer(shop));
    const elsewhere = await takeOrder(await newCustomer(shop));
    const failedOne = await theMessage(mine.orderId, 'confirmed');
    expect(await dispatchMessage(shop.tenantId, failedOne.id, refused)).toBe('failed');

    await expect(retryMessage(reception, failedOne.id)).rejects.toThrow(PermissionError);
    await expect(retryMessage(tailor, failedOne.id, mine.orderId)).rejects.toThrow(PermissionError);
    expect(await retryMessage(reception, failedOne.id, elsewhere.orderId)).toEqual({ ok: false, reason: 'changed' });
    expect(await retryMessage(reception, failedOne.id, 'nope')).toEqual({ ok: false, reason: 'changed' });
    expect(await retryMessage(foreign, failedOne.id)).toEqual({ ok: false, reason: 'changed' });
    expect(await retryMessage(driver, failedOne.id, mine.orderId)).toEqual({ ok: true, sendAt: expect.any(Date), byHand: false });

    await expect(stopMessage(reception, failedOne.id)).rejects.toThrow(PermissionError);
    expect(await stopMessage(reception, failedOne.id, elsewhere.orderId)).toEqual({ ok: false });
    expect(await stopMessage(foreign, failedOne.id)).toEqual({ ok: false });
    expect(await stopMessage(reception, failedOne.id, mine.orderId)).toEqual({ ok: true });
    expect(await messageIn(shop, failedOne.id)).toMatchObject({ status: 'cancelled', note: 'stopped' });
    expect(await stopMessage(reception, failedOne.id, mine.orderId)).toEqual({ ok: false });
    expect(await dispatchMessage(shop.tenantId, failedOne.id)).toBe('skipped');

    // The owner stops any waiting message from the outbox.
    const waitingThere = await theMessage(elsewhere.orderId, 'confirmed');
    expect(await stopMessage(owner, waitingThere.id)).toEqual({ ok: true });
  });
});

describe('the customer’s data (PDPL)', () => {
  it('the export has the messages the shop sent them, with their text', async () => {
    const o = await takeOrder(await newCustomer(shop));
    const m = await theMessage(o.orderId, 'confirmed');
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('sent');
    const data = await exportCustomer(owner, o.customerId);
    expect(data?.messages).toEqual([
      { kind: 'confirmed', status: 'sent', channel: 'whatsapp', to: o.mobile, language: 'ar', body: m.body, createdAt: m.createdAt.toISOString(), sentAt: expect.any(String) },
    ]);
  });
});
