/**
 * Messages the shop sends itself, from its own WhatsApp (decisions 342 to 344), through the server
 * services on the app's database role, on a server with no provider: what waits and what a change
 * writes again, what the shop does with a message, the list of those to send, a design's approval,
 * the offers there are none of, and the messages made before.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OutboundMessage } from '@/generated/prisma/client';
import { addDays, riyadhDay } from '@/domain/calendar';
import { specFields, type DesignSpec } from '@/domain/catalog';
import { HAND_UNDO_MINUTES, HAND_WAIT_DAYS, type MessageKind, type MessageStatus } from '@/domain/messages';
import type { Role } from '@/domain/roles';
import { formatDay, formatMoney } from '@/i18n/format';
import { settleShopForHand } from '@/server/by-hand';
import { saveDirectGarment } from '@/server/catalog';
import { getDashboard } from '@/server/dashboard';
import { saveCustomer, type CustomerInput } from '@/server/customers';
import { createDesign, freezeApproval, getDesign, sendDesign, unanswered } from '@/server/designs';
import { uuidv7 } from '@/server/ids';
import { linkHashFor } from '@/server/link-tokens';
import { openLink } from '@/server/links';
import {
  changeByHand,
  getMessageSetup,
  listMessagesToSend,
  orderMessagesOf,
  outbox,
  retryMessage,
  saveMarketingTemplate,
  sendMarketing,
  sendOrderLink,
  type MessageRowView,
} from '@/server/messages';
import { bookFitting, cancelOrder, changePromisedDate, createOrder } from '@/server/orders';
import { handOver, recordPayment } from '@/server/payments';
import { advancePiece } from '@/server/production';
import { openReceipt, stopReceipt } from '@/server/receipts';
import { applyShopRetention } from '@/server/retention';
import { dispatchMessage } from '@/server/sending';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

// No provider, whatever the .env says: the settings are read when a service first needs them.
vi.hoisted(() => {
  process.env.SMS_DRIVER = 'hand';
});

let shop: TestShop;
let other: TestShop;
let before: TestShop;
let owner: Viewer;
let reception: Viewer;
let driver: Viewer;
let tailor: Viewer;
let foreign: Viewer;
let abaya: string;

const PRICE = 36_000;
const DEPOSIT = 10_000;
const today = () => riyadhDay(new Date());
const newMobile = () => `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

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

/** A customer who gets WhatsApp messages in Arabic and agreed to offers. */
async function newCustomer(s: TestShop) {
  const mobile = newMobile();
  const name = 'فهد القحطاني';
  return withTenant(s.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name, nameKey: name, mobile, homeBranchId: s.branchId, channel: 'whatsapp', language: 'ar', marketingConsent: true, marketingConsentAt: new Date() },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: 'self' } });
    const sizes = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: s.staffId, source: 'body', ...sizes } });
    return { customerId: customer.id, profileId: profile.id, mobile };
  });
}

/** An abaya taken at the counter, with a deposit, promised in a week. */
async function takeOrder() {
  const person = await newCustomer(shop);
  const made = await createOrder(reception, {
    customerId: person.customerId,
    profileId: person.profileId,
    branchId: shop.branchId,
    source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
    quantity: 1,
    rush: false,
    note: null,
    promisedOn: addDays(today(), 7),
    shownTotal: PRICE,
    deposit: { amount: DEPOSIT, method: 'cash' },
    fitting: null,
    delivery: null,
  });
  if (!made.ok) throw new Error(`order not taken: ${JSON.stringify(made)}`);
  return { ...person, orderId: made.id, number: made.number };
}

/** Moves the order's piece on, stage by stage, until it is ready. */
async function makeReady(orderId: string): Promise<void> {
  const pieceNow = () => withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId }, select: { id: true, stage: true } }));
  for (let piece = await pieceNow(); piece.stage !== 'ready'; piece = await pieceNow()) {
    const moved = await advancePiece(owner, piece.id, piece.stage);
    if (!moved.ok) throw new Error(`could not finish ${piece.stage}: ${moved.reason}`);
  }
}

const rowsOf = (orderId: string) =>
  withTenant(shop.tenantId, (tx) => tx.outboundMessage.findMany({ where: { orderId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));

/** The order's messages as its page shows them, the newest first. */
const shown = (orderId: string) => withTenant(shop.tenantId, (tx) => orderMessagesOf(tx, orderId, new Date()));

/** The one message of the order of that kind and status, as its page shows it. */
async function theOne(orderId: string, kind: MessageKind, status: MessageStatus = 'queued'): Promise<MessageRowView> {
  const found = (await shown(orderId)).filter((m) => m.kind === kind && m.status === status);
  expect(found, `${kind} ${status}`).toHaveLength(1);
  const [m] = found;
  if (!m) throw new Error(`no ${status} ${kind} message`);
  return m;
}

const stored = (id: string, s: TestShop = shop) => withTenant(s.tenantId, (tx) => tx.outboundMessage.findUniqueOrThrow({ where: { id } }));

const waitingKinds = async (orderId: string) => (await rowsOf(orderId)).filter((m) => m.status === 'queued').map((m) => m.kind);

/** Changes a stored message's columns, as time or an earlier version would have left them. */
const put = (ids: string[], data: Partial<OutboundMessage>, s: TestShop = shop) =>
  withTenant(s.tenantId, (tx) => tx.outboundMessage.updateMany({ where: { id: { in: ids } }, data }));

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** Its place among those to send, for the front desk; -1 when it isn't there. */
const placeOf = async (id: string) => ((await listMessagesToSend(reception)) ?? []).findIndex((m) => m.id === id);

const jobsOf = (id: string) => asOwner(async (c) => (await c.query("SELECT 1 FROM pgboss.job WHERE name = 'messages.send' AND data->>'messageId' = $1", [id])).rowCount);

beforeAll(async () => {
  [shop, other, before] = [await createShop('HAND1'), await createShop('HAND2'), await createShop('HAND3')];
  [owner, reception, driver, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'driver'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
  await viewerAs(before, 'owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  abaya = garment.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId, before.tenantId]);
});

describe('an order’s messages', () => {
  it('wait for someone at the shop, written out, and nothing goes on its own', async () => {
    const o = await takeOrder();
    const m = await theOne(o.orderId, 'confirmed');
    expect(m).toMatchObject({ byHand: true, task: 'waiting', channel: 'whatsapp', sentAt: null });
    // The whole text: the shop's name, and a link that opens this order.
    const token = /\/r\/([A-Za-z0-9_-]{43})/.exec(m.hand?.text ?? '')?.[1] ?? '';
    expect(m.hand?.text.startsWith('محل HAND1: ')).toBe(true);
    expect((await openReceipt(token))?.order).toMatchObject({ number: o.number });
    expect(m.hand?.href).toBe(`https://wa.me/${o.mobile.slice(1)}?text=${encodeURIComponent(m.hand?.text ?? '')}`);
    // The link is in what the shop's people see, not in what is kept.
    expect(m.body).toContain('{link}');
    expect(JSON.stringify(await rowsOf(o.orderId))).not.toContain(token);
    expect(await jobsOf(m.id)).toBe(0);
    expect(await dispatchMessage(shop.tenantId, m.id)).toBe('skipped');
    expect(await stored(m.id)).toMatchObject({ status: 'queued', attempts: 0 });
  });

  it('a changed date: one delay at a time, and the confirmation nobody sent says the new date', async () => {
    const o = await takeOrder();
    const first = await theOne(o.orderId, 'confirmed');
    expect(first.body).toContain(formatDay(addDays(today(), 7), 'ar'));
    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 9))).toEqual({ ok: true });
    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 10))).toEqual({ ok: true });
    expect(await waitingKinds(o.orderId)).toEqual(['delayed', 'confirmed']);
    for (const kind of ['confirmed', 'delayed'] as const) expect((await theOne(o.orderId, kind)).body).toContain(formatDay(addDays(today(), 10), 'ar'));
    expect(await stored(first.id)).toMatchObject({ status: 'cancelled', note: 'outdated' });

    // Sent, it stays as it went; an earlier date is no delay.
    expect(await changeByHand(reception, (await theOne(o.orderId, 'confirmed')).id, 'sent')).toEqual({ ok: true });
    expect(await changePromisedDate(reception, o.orderId, addDays(today(), 8))).toEqual({ ok: true });
    expect(await waitingKinds(o.orderId)).toEqual([]);
    expect((await theOne(o.orderId, 'confirmed', 'sent')).body).toContain(formatDay(addDays(today(), 10), 'ar'));
  });

  it('once ready, only that is worth sending; a payment changes the balance it asks for', async () => {
    const o = await takeOrder();
    expect(await bookFitting(reception, o.orderId, addDays(today(), 3), '17:00')).toEqual({ ok: true });
    expect(await waitingKinds(o.orderId)).toEqual(['confirmed', 'fitting_reminder']);
    // The reminder's day is still to come.
    const reminder = await theOne(o.orderId, 'fitting_reminder');
    expect(reminder.task).toBeNull();
    expect(await placeOf(reminder.id)).toBe(-1);

    // The test shop's "ready" says only the number: the standard one gives the code and the balance.
    await withTenant(shop.tenantId, (tx) => tx.messageTemplate.deleteMany({ where: { key: 'ready' } }));
    await makeReady(o.orderId);
    expect(await waitingKinds(o.orderId)).toEqual(['ready']);
    const ready = await theOne(o.orderId, 'ready');
    expect(ready.hand?.text).toContain(formatMoney(PRICE - DEPOSIT, 'ar'));

    expect(await recordPayment(reception, o.orderId, 5_000, 'mada')).toMatchObject({ ok: true });
    const now = await theOne(o.orderId, 'ready');
    expect(now.hand?.text).toContain(formatMoney(PRICE - DEPOSIT - 5_000, 'ar'));
    // Marked as sent, then not after all, with a payment in between: it says the balance of now.
    expect(await changeByHand(reception, now.id, 'sent')).toEqual({ ok: true });
    expect(await recordPayment(reception, o.orderId, 1_000, 'cash')).toMatchObject({ ok: true });
    expect(await changeByHand(reception, now.id, 'back')).toEqual({ ok: true });
    expect((await theOne(o.orderId, 'ready')).hand?.text).toContain(formatMoney(PRICE - DEPOSIT - 6_000, 'ar'));

    // Handed over: the thank-you takes its place.
    const code = await withTenant(shop.tenantId, async (tx) => (await tx.order.findUniqueOrThrow({ where: { id: o.orderId }, select: { pickupCode: true } })).pickupCode);
    expect(await handOver(driver, o.orderId, { code, paid: PRICE - DEPOSIT - 6_000, method: 'cash', owe: false })).toMatchObject({ ok: true, receipt: 'byHand' });
    expect(await waitingKinds(o.orderId)).toEqual(['delivered']);
  });

  it('go to the number, and the way, the customer has now', async () => {
    const o = await takeOrder();
    const m = await theOne(o.orderId, 'confirmed');
    const mobile = newMobile();
    await withTenant(shop.tenantId, (tx) => tx.customer.update({ where: { id: o.customerId }, data: { mobile, channel: 'sms' } }));
    expect((await theOne(o.orderId, 'confirmed')).hand?.href.startsWith(`sms:${mobile}?&body=`)).toBe(true);
    expect(await changeByHand(reception, m.id, 'sent')).toEqual({ ok: true });
    expect(await stored(m.id)).toMatchObject({ status: 'sent', to: mobile, channel: 'sms' });
  });

  it('a new link from the order page is one more to send, and stops the one before', async () => {
    const o = await takeOrder();
    const first = await theOne(o.orderId, 'confirmed');
    await withTenant(shop.tenantId, (tx) => tx.orderLink.updateMany({ where: { orderId: o.orderId }, data: { createdAt: daysAgo(1) } }));
    expect(await sendOrderLink(driver, o.orderId)).toEqual({ ok: true, kind: 'confirmed', byHand: true });
    const second = await theOne(o.orderId, 'confirmed');
    expect(second.id).not.toBe(first.id);
    expect(second.hand?.text).not.toBe(first.hand?.text);
    expect((await stored(first.id)).status).toBe('cancelled');
  });
});

describe('what the shop does with a message', () => {
  it('sent, back, put aside, back again; asked twice, the second finds it done', async () => {
    const o = await takeOrder();
    const { id } = await theOne(o.orderId, 'confirmed');
    for (let twice = 0; twice < 2; twice++) expect(await changeByHand(driver, id, 'sent')).toEqual({ ok: true });
    expect(await stored(id)).toMatchObject({ status: 'sent', provider: 'hand', providerRef: null, attempts: 1, sentAt: expect.any(Date) });
    // It can be opened again, and stays where it was for a while.
    expect(await theOne(o.orderId, 'confirmed', 'sent')).toMatchObject({ task: 'sent', hand: { href: expect.stringContaining('https://wa.me/') } });
    expect(await changeByHand(reception, id, 'drop')).toEqual({ ok: false });

    for (let twice = 0; twice < 2; twice++) expect(await changeByHand(reception, id, 'back')).toEqual({ ok: true });
    expect(await stored(id)).toMatchObject({ status: 'queued', provider: null, sentAt: null, attempts: 0 });

    for (let twice = 0; twice < 2; twice++) expect(await changeByHand(owner, id, 'drop')).toEqual({ ok: true });
    expect(await theOne(o.orderId, 'confirmed', 'cancelled')).toMatchObject({ note: 'stopped', task: 'dropped' });
    expect(await changeByHand(reception, id, 'sent')).toEqual({ ok: false });
    expect(await changeByHand(reception, id, 'back')).toEqual({ ok: true });
    expect(await theOne(o.orderId, 'confirmed')).toMatchObject({ task: 'waiting', note: null });
  });

  it('is for whoever hands orders over, and for their own shop’s messages', async () => {
    const o = await takeOrder();
    const { id } = await theOne(o.orderId, 'confirmed');
    await expect(changeByHand(tailor, id, 'sent')).rejects.toThrow(PermissionError);
    await expect(listMessagesToSend(tailor)).rejects.toThrow(PermissionError);
    for (const change of ['sent', 'drop', 'back'] as const) expect(await changeByHand(foreign, id, change)).toEqual({ ok: false });
    expect(((await listMessagesToSend(foreign)) ?? []).some((m) => m.id === id)).toBe(false);
    for (const wrong of ['nope', randomUUID()]) expect(await changeByHand(reception, wrong, 'sent')).toEqual({ ok: false });
    expect((await stored(id)).status).toBe('queued');
  });

  it('one that no longer holds isn’t shown to send, and can’t be marked as sent', async () => {
    const stopped = await takeOrder();
    const m = await theOne(stopped.orderId, 'confirmed');
    expect(await stopReceipt(reception, stopped.orderId)).toEqual({ ok: true });
    expect(await theOne(stopped.orderId, 'confirmed', 'cancelled')).toMatchObject({ note: 'linkClosed', hand: null, task: null });
    expect(await changeByHand(reception, m.id, 'sent')).toEqual({ ok: false });
    expect(await placeOf(m.id)).toBe(-1);

    const cancelled = await takeOrder();
    const n = await theOne(cancelled.orderId, 'confirmed');
    expect(await cancelOrder(owner, cancelled.orderId, { reason: 'غيّر رأيه', refund: { amount: DEPOSIT, method: 'cash' } })).toMatchObject({ ok: true });
    expect(await changeByHand(reception, n.id, 'sent')).toEqual({ ok: false });
    expect(await changeByHand(reception, n.id, 'back')).toEqual({ ok: false });
  });
});

describe('the messages to send', () => {
  it('are in order, those just handled in their places, for three days; “ready” for as long as it is true', async () => {
    const [a, b, c] = [await takeOrder(), await takeOrder(), await takeOrder()];
    await makeReady(c.orderId);
    const [first, second, ready] = [await theOne(a.orderId, 'confirmed'), await theOne(b.orderId, 'confirmed'), await theOne(c.orderId, 'ready')];
    const list = (await listMessagesToSend(reception)) ?? [];
    const places = [ready.id, first.id, second.id].map((id) => list.findIndex((m) => m.id === id));
    expect(places.every((p) => p >= 0)).toBe(true);
    expect([...places].sort((x, y) => x - y)).toEqual(places);
    expect(list.find((m) => m.id === ready.id)).toMatchObject({ customerName: 'فهد القحطاني', order: { number: c.number }, design: null, task: 'waiting' });
    // The dashboard reads the same list.
    expect((await getDashboard(owner)).toSend?.map((m) => m.id)).toEqual(list.map((m) => m.id));

    // Sent by mistake: it stays in its place for a while, then leaves the list.
    await changeByHand(reception, first.id, 'sent');
    const handled = ((await listMessagesToSend(reception)) ?? []).find((m) => m.id === first.id);
    expect(handled?.task).toBe('sent');
    expect(await placeOf(first.id)).toBe(places[1]);
    await asOwner((client) => client.query('UPDATE outbound_messages SET updated_at = now() - make_interval(mins => $2) WHERE id = $1', [first.id, HAND_UNDO_MINUTES + 1]));
    expect(await placeOf(first.id)).toBe(-1);
    expect(await theOne(a.orderId, 'confirmed', 'sent')).toMatchObject({ task: null, hand: { text: expect.any(String) } });

    await put([second.id, ready.id], { sendAt: daysAgo(HAND_WAIT_DAYS + 1) });
    expect(await placeOf(second.id)).toBe(-1);
    expect(await placeOf(ready.id)).toBeGreaterThanOrEqual(0);
    // Its order says what became of it at once; the night closes it.
    expect(await theOne(b.orderId, 'confirmed', 'cancelled')).toMatchObject({ note: 'notSent', task: null, hand: null });
    expect((await stored(second.id)).status).toBe('queued');
    await applyShopRetention(shop.tenantId);
    expect(await stored(second.id)).toMatchObject({ status: 'cancelled', note: 'notSent' });
    expect((await stored(ready.id)).status).toBe('queued');
  });

  it('of a paused shop wait for it to open again', async () => {
    const o = await takeOrder();
    const m = await theOne(o.orderId, 'confirmed');
    const pause = (at: Date | null) => asOwner((c) => c.query('UPDATE tenants SET suspended_at = $2 WHERE id = $1', [shop.tenantId, at]));
    await pause(new Date());
    try {
      expect(await placeOf(m.id)).toBe(-1);
      await applyShopRetention(shop.tenantId);
      expect((await stored(m.id)).status).toBe('queued');
    } finally {
      await pause(null);
    }
    expect(await placeOf(m.id)).toBeGreaterThanOrEqual(0);
  });

  it('are counted in the outbox, which closes those nobody sent in time', async () => {
    const o = await takeOrder();
    const m = await theOne(o.orderId, 'confirmed');
    const count = async () => (await outbox(owner, 'waiting')).counts.waiting;
    const waiting = await count();
    const view = await outbox(owner, 'waiting');
    expect(view.byHand).toBe(true);
    expect(view.rows.find((r) => r.id === m.id)).toMatchObject({ task: 'waiting', order: { number: o.number } });
    await changeByHand(owner, m.id, 'sent');
    expect(await count()).toBe(waiting - 1);
    expect((await outbox(owner, 'waiting')).rows.find((r) => r.id === m.id)?.task).toBe('sent');
    await changeByHand(owner, m.id, 'back');
    await put([m.id], { sendAt: daysAgo(HAND_WAIT_DAYS) });
    expect(await count()).toBe(waiting - 1);
    expect(await stored(m.id)).toMatchObject({ status: 'cancelled', note: 'notSent' });
  });
});

/** A design sent to its customer for approval: its message waits for the shop to send it. */
async function sentDesign(person?: Awaited<ReturnType<typeof newCustomer>>) {
  const who = person ?? (await newCustomer(shop));
  const made = await createDesign(reception, who.customerId, who.profileId, specFields(TEST_SPEC as unknown as DesignSpec));
  if (!made.ok) throw new Error(JSON.stringify(made));
  const draft = await getDesign(reception, made.id);
  const sent = await sendDesign(reception, made.id, draft?.revision ?? 0);
  if (!sent.ok) throw new Error(sent.reason);
  return { ...who, id: made.id, url: sent.url, byHand: sent.byHand };
}

describe('a customer’s number corrected', () => {
  const tokenOf = (text: string | undefined) => /\/[rl]\/([A-Za-z0-9_-]{43})/.exec(text ?? '')?.[1] ?? '';
  const saved = (customerId: string, over: Partial<CustomerInput>) =>
    saveCustomer(reception, customerId, {
      name: 'فهد القحطاني',
      mobile: null,
      homeBranchId: shop.branchId,
      vip: false,
      channel: 'whatsapp',
      language: 'ar',
      marketingConsent: true,
      notes: null,
      isCompany: false,
      vatNumber: null,
      poNumber: null,
      address: null,
      ...over,
    });

  it('closes what went to the number before, and writes to the new one', async () => {
    const o = await takeOrder();
    const d = await sentDesign(o);
    const wrong = await theOne(o.orderId, 'confirmed');
    const approval = (await getDesign(reception, d.id))?.message;
    for (const id of [wrong.id, approval?.id ?? '']) expect(await changeByHand(reception, id, 'sent')).toEqual({ ok: true });
    const [orderToken, designToken] = [tokenOf(wrong.hand?.text), tokenOf(d.url)];

    // Another change to the customer closes nothing.
    expect(await saved(o.customerId, { mobile: o.mobile, notes: 'يفضل المساء' })).toEqual({ ok: true, id: o.customerId });
    expect((await openReceipt(orderToken))?.state).toBe('open');

    const right = newMobile();
    expect(await saved(o.customerId, { mobile: right })).toEqual({ ok: true, id: o.customerId, moved: { orders: 1, byHand: true, designs: 1 } });
    expect(await openReceipt(orderToken)).toMatchObject({ state: 'stopped', order: null });
    expect(await openLink(designToken)).toMatchObject({ state: 'stopped', design: null });
    const next = await theOne(o.orderId, 'confirmed');
    expect(next.hand?.href).toContain(`wa.me/${right.slice(1)}?`);
    expect((await openReceipt(tokenOf(next.hand?.text)))?.order).toMatchObject({ number: o.number });
    // The one that went stays in the record, and can't be opened to send again with its closed link.
    expect((await theOne(o.orderId, 'confirmed', 'sent')).hand).toBeNull();
    const events = await withTenant(shop.tenantId, (tx) => tx.orderEvent.findMany({ where: { orderId: o.orderId, kind: { in: ['receipt_stopped', 'receipt_sent'] } }, orderBy: { id: 'asc' }, select: { kind: true, staffId: true } }));
    expect(events).toEqual([{ kind: 'receipt_stopped', staffId: reception.staffId }, { kind: 'receipt_sent', staffId: reception.staffId }]);
    expect((await getDesign(reception, d.id))?.events.some((e) => e.kind === 'link_stopped')).toBe(true);
  });

  it('gives a message still waiting a link that opens, and leaves an order handed over alone', async () => {
    const o = await takeOrder();
    const first = await theOne(o.orderId, 'confirmed');
    expect(await changeByHand(reception, first.id, 'sent')).toEqual({ ok: true });
    await withTenant(shop.tenantId, async (tx) => {
      await tx.messageTemplate.deleteMany({ where: { key: 'ready' } });
      const linkId = (await tx.outboundMessage.findUniqueOrThrow({ where: { id: first.id }, select: { orderLinkId: true } })).orderLinkId;
      expect(linkId).not.toBeNull();
    });
    await makeReady(o.orderId);
    const ready = await theOne(o.orderId, 'ready');
    // A shop whose "ready" carries the order's link: the same one as the confirmation, which went.
    const link = (await stored(first.id)).orderLinkId;
    await put([ready.id], { body: 'جاهز {link}', orderLinkId: link });
    const right = newMobile();
    expect(await saved(o.customerId, { mobile: right })).toMatchObject({ ok: true, moved: { orders: 1, byHand: true, designs: 0 } });
    const waiting = await theOne(o.orderId, 'ready');
    expect(waiting.id).toBe(ready.id);
    expect((await openReceipt(tokenOf(waiting.hand?.text)))?.state).toBe('open');
    expect((await openReceipt(tokenOf(first.hand?.text)))?.state).toBe('stopped');

    // Handed over and thanked: a number changed later closes that link, and sends nothing.
    const code = await withTenant(shop.tenantId, async (tx) => (await tx.order.findUniqueOrThrow({ where: { id: o.orderId }, select: { pickupCode: true } })).pickupCode);
    expect(await handOver(driver, o.orderId, { code, paid: PRICE - DEPOSIT, method: 'cash', owe: false })).toMatchObject({ ok: true });
    const thanks = await theOne(o.orderId, 'delivered');
    expect(await changeByHand(reception, thanks.id, 'sent')).toEqual({ ok: true });
    expect(await saved(o.customerId, { mobile: newMobile() })).toMatchObject({ ok: true, moved: { orders: 0, designs: 0 } });
    expect((await openReceipt(tokenOf(thanks.hand?.text)))?.state).toBe('stopped');
    expect(await waitingKinds(o.orderId)).toEqual([]);
  });

  it('closes them too when the number is taken away, with nothing left to send', async () => {
    const o = await takeOrder();
    const first = await theOne(o.orderId, 'confirmed');
    expect(await changeByHand(reception, first.id, 'sent')).toEqual({ ok: true });
    expect(await saved(o.customerId, { mobile: null })).toMatchObject({ ok: true, moved: { orders: 0 } });
    expect((await openReceipt(tokenOf(first.hand?.text)))?.state).toBe('stopped');
    expect(await waitingKinds(o.orderId)).toEqual([]);
  });
});

describe('a design’s approval', () => {
  const unansweredNow = () => withTenant(shop.tenantId, async (tx) => (await unanswered(tx, new Date(Date.now() + 60_000))).count);

  it('waits in the studio with its link; until it is sent, there is no answer to wait for', async () => {
    const earlier = await unansweredNow();
    const d = await sentDesign();
    expect(d.byHand).toBe(true);
    const message = (await getDesign(reception, d.id))?.message;
    expect(message).toMatchObject({ kind: 'approval', task: 'waiting' });
    expect(message?.hand?.text).toContain(d.url);
    const token = /\/l\/([A-Za-z0-9_-]{43})/.exec(message?.hand?.text ?? '')?.[1] ?? '';
    expect((await openLink(token))?.state).toBe('open');
    // The history says the link was made, by no channel yet.
    expect((await getDesign(reception, d.id))?.events.find((e) => e.kind === 'sent')?.channel).toBeNull();

    expect(await unansweredNow()).toBe(earlier);
    expect(await changeByHand(reception, message?.id ?? '', 'sent')).toEqual({ ok: true });
    expect(await unansweredNow()).toBe(earlier + 1);
  });

  it('ends with the design approved at the counter meanwhile', async () => {
    const d = await sentDesign();
    const design = await getDesign(reception, d.id);
    if (!design?.price) throw new Error('no price');
    const id = design.message?.id ?? '';
    const { revision, price } = design;
    const via = { channel: 'counter', staffId: reception.staffId, revision } as const;
    await withTenant(shop.tenantId, (tx) => freezeApproval(tx, d.id, via, price.total, { signatureKey: null, imageKey: null }, new Date()));
    expect((await getDesign(reception, d.id))?.message).toMatchObject({ status: 'cancelled', note: 'answered', hand: null, task: null });
    expect(await placeOf(id)).toBe(-1);
    expect(await changeByHand(reception, id, 'sent')).toEqual({ ok: false });
  });
});

describe('what no provider can send', () => {
  it('offers: there are none, and one that was waiting is closed', async () => {
    expect(await getMessageSetup(owner)).toMatchObject({ byHand: true });
    const saved = await saveMarketingTemplate(owner, null, { nameAr: 'عرض', nameEn: '', bodyAr: 'خصم على ثياب العيد.', bodyEn: 'A discount on Eid thobes.' });
    if (!saved.ok || !('id' in saved)) throw new Error(JSON.stringify(saved));
    await newCustomer(shop);
    expect(await sendMarketing(owner, saved.id)).toEqual({ ok: false, reason: 'noService' });
    expect(await withTenant(shop.tenantId, (tx) => tx.outboundMessage.count({ where: { kind: 'marketing' } }))).toBe(0);
  });

  it('a message queued while there was a provider waits for the shop; one that failed comes back to it', async () => {
    const o = await takeOrder();
    const { id } = await theOne(o.orderId, 'confirmed');
    await put([id], { byHand: false });
    expect(await dispatchMessage(shop.tenantId, id)).toBe('skipped');
    expect(await stored(id)).toMatchObject({ status: 'queued', byHand: true, attempts: 0 });

    await put([id], { byHand: false, status: 'failed', note: 'busy line' });
    expect(await retryMessage(reception, id, o.orderId)).toMatchObject({ ok: true, byHand: true });
    expect(await theOne(o.orderId, 'confirmed')).toMatchObject({ byHand: true, task: 'waiting' });
    expect(await jobsOf(id)).toBe(0);
  });
});

describe('the messages a test provider kept', () => {
  it('are said not to have been sent; “ready” of an order still to collect waits for the shop, with the balance of now', async () => {
    // Before: two orders of the shop, their confirmations and a "ready" marked as sent; a reminder and an offer queued.
    const [open, waits] = [await takeOrder(), await takeOrder()];
    await makeReady(waits.orderId);
    const confirmed = await theOne(open.orderId, 'confirmed');
    const ready = await theOne(waits.orderId, 'ready');
    const kept = { byHand: false, provider: 'dev', sentAt: daysAgo(1), attempts: 1 } as const;
    await put([confirmed.id], { ...kept, status: 'delivered', providerRef: randomUUID(), deliveredAt: daysAgo(1) });
    await put([ready.id], { ...kept, status: 'sent', providerRef: randomUUID() });
    expect(await recordPayment(reception, waits.orderId, 2_000, 'cash')).toMatchObject({ ok: true });
    expect(await bookFitting(reception, open.orderId, addDays(today(), 3), '17:00')).toEqual({ ok: true });
    const reminder = await theOne(open.orderId, 'fitting_reminder');
    const id = uuidv7();
    const offer = await withTenant(shop.tenantId, (tx) =>
      tx.outboundMessage.create({
        data: { id, optOutHash: linkHashFor('optOut', id), kind: 'marketing', customerId: open.customerId, channel: 'whatsapp', to: open.mobile, language: 'ar', body: 'عرض', sendAt: new Date() },
      }),
    );
    await put([reminder.id], { byHand: false });

    const settled = await settleShopForHand(shop.tenantId);
    expect(settled.unsent).toBeGreaterThanOrEqual(2);
    expect(settled.waiting).toBeGreaterThanOrEqual(2);
    expect(await stored(confirmed.id)).toMatchObject({ status: 'cancelled', note: 'noService', provider: null, sentAt: null, deliveredAt: null });
    expect(await stored(offer.id)).toMatchObject({ status: 'cancelled', note: 'noService' });
    expect(await stored(reminder.id)).toMatchObject({ status: 'queued', byHand: true });
    expect((await theOne(waits.orderId, 'ready')).hand?.text).toContain(formatMoney(PRICE - DEPOSIT - 2_000, 'ar'));

    // Once: what the shop sent itself since then stays sent, and nothing is left to settle.
    expect(await changeByHand(reception, (await theOne(waits.orderId, 'ready')).id, 'sent')).toEqual({ ok: true });
    expect(await settleShopForHand(shop.tenantId)).toEqual({ unsent: 0, waiting: 0 });
    expect((await theOne(waits.orderId, 'ready', 'sent')).byHand).toBe(true);
  });

  it('stay as they are in the demo shop: its customers are invented', async () => {
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [before.tenantId]));
    await put([before.messageId], { provider: 'dev', status: 'sent' }, before);
    expect(await settleShopForHand(before.tenantId)).toEqual({ unsent: 0, waiting: 0 });
    expect((await stored(before.messageId, before)).status).toBe('sent');
  });
});
