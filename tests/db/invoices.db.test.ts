/**
 * Tax invoices, credit notes and the receipt link through the real services, as the app's
 * database role (brief rules 9 to 11; ZATCA's generation phase): the invoice issued with the
 * order, or later once what it needs is there; the credit note when an order is cancelled; the
 * month's invoices in Finance; the receipt link; and deleting a customer whose orders and
 * invoices the shop keeps.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, monthAfter, riyadhDay } from '@/domain/calendar';
import { qrTimestamp, readZatcaQr, sar } from '@/domain/invoice';
import { vatIncluded } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { saveDirectGarment } from '@/server/catalog';
import { customerDeletion, deleteCustomer, getCustomer, searchCustomers } from '@/server/customers';
import { db } from '@/server/db';
import { invoiceDocument, invoiceMonth, INVOICES_PAGE, monthDocuments } from '@/server/invoices';
import { cancelOrder, createOrder, getOrder, issueOrderInvoice, type NewOrderInput } from '@/server/orders';
import { handOver, recordPayment, type HandOverInput } from '@/server/payments';
import { sendOrderLink } from '@/server/messages';
import { linkDocument, openReceipt, stopReceipt } from '@/server/receipts';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, sendQueued, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let driver: Viewer;
let tailor: Viewer;
let foreign: Viewer;
let abaya: string;

const VAT_NUMBER = '300000000000003';
const ADDRESS = 'حي العليا، الرياض';
const COMPANY_ADDRESS = 'حي الملقا، الرياض';
const ABAYA = 36_000;
const ABAYA_VAT = vatIncluded(ABAYA);
const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
const DAY_MS = 86_400_000;

const today = () => riyadhDay(new Date());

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

const randomMobile = () => `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** A customer with their measurements: a person, or a company account. */
async function newCustomer(
  over: { mobile?: string | null; channel?: 'whatsapp' | 'sms' | 'receipt'; company?: { vatNumber: string | null; address: string | null; poNumber: string | null } } = {},
): Promise<Person> {
  const mobile = over.mobile === undefined ? randomMobile() : over.mobile;
  const name = over.company ? 'شركة الاختبار' : 'سعد الدوسري';
  return withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name, nameKey: name, mobile, homeBranchId: shop.branchId, channel: over.channel ?? 'whatsapp', isCompany: !!over.company, ...over.company },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: over.company ? 'size' : 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', ...MM } });
    return { customerId: customer.id, profileId: profile.id, mobile };
  });
}

/** An abaya taken at the counter, with a deposit, and the order as its page shows it. */
async function abayaOrder(person: Person, deposit: { amount: number; method: string } | null = { amount: 10_000, method: 'cash' }, branchId = shop.branchId) {
  const input: NewOrderInput = {
    customerId: person.customerId,
    profileId: person.profileId,
    branchId,
    source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
    quantity: 1,
    rush: false,
    note: 'تضييق الأكمام',
    promisedOn: addDays(today(), 7),
    shownTotal: ABAYA,
    deposit,
    fitting: null,
    delivery: null,
  };
  const result = await createOrder(reception, input);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  const view = await getOrder(owner, String(result.number));
  if (!view) throw new Error('order not found');
  return view;
}

const ready = (orderId: string) =>
  withTenant(shop.tenantId, async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { stage: 'ready' } });
    await tx.orderItem.updateMany({ where: { orderId }, data: { stage: 'ready' } });
  });

const hand = (code: string, over: Partial<HandOverInput> = {}): HandOverInput => ({ code, paid: null, method: null, owe: false, ...over });

const numberIn = (typed: string | undefined) => Number(/-(\d+)$/.exec(typed ?? '')?.[1] ?? Number.NaN);

/** The order link's token, from the last message to the customer (the development outbox). */
async function tokenSentTo(mobile: string | null): Promise<string> {
  const message = await db().devOutboxMessage.findFirst({ where: { to: mobile ?? '' }, orderBy: { createdAt: 'desc' } });
  const token = /\/r\/([A-Za-z0-9_-]{43})$/.exec(message?.body ?? '')?.[1];
  if (!token) throw new Error(`no receipt link in ${message?.body}`);
  return token;
}

beforeAll(async () => {
  [shop, other] = [await createShop('INV1'), await createShop('INV2')];
  // What an invoice needs: the shop's VAT number and its showroom's address.
  await withTenant(shop.tenantId, async (tx) => {
    await tx.tenant.update({ where: { id: shop.tenantId }, data: { vatNumber: VAT_NUMBER, crNumber: '1010000000' } });
    await tx.branch.update({ where: { id: shop.branchId }, data: { address: ADDRESS } });
  });
  [owner, reception, driver, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'driver'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  abaya = garment.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('tax invoices (rule 10)', () => {
  it('are issued with the order: a simplified one for a person, frozen, with its QR code', async () => {
    const o = await abayaOrder(await newCustomer());
    expect(o.invoiceGaps).toBeNull();
    expect(o.invoices).toEqual([
      {
        id: expect.any(String),
        type: 'invoice',
        kind: 'simplified',
        number: expect.stringMatching(/^INV-\d+$/),
        issuedAt: o.createdAt,
        total: ABAYA,
        vat: ABAYA_VAT,
        reason: null,
        credits: null,
        creditedBy: null,
        einv: null,
      },
    ]);
    const number = o.invoices[0]?.number ?? '';

    const doc = await invoiceDocument(reception, number);
    expect(doc).toMatchObject({
      type: 'invoice',
      kind: 'simplified',
      buyer: null,
      net: ABAYA - ABAYA_VAT,
      vat: ABAYA_VAT,
      total: ABAYA,
      reason: null,
      credits: null,
      order: { id: o.id, number: o.number },
      demo: false,
      seller: { nameAr: 'محل INV1', nameEn: 'Shop INV1', vatNumber: VAT_NUMBER, crNumber: '1010000000', address: ADDRESS, branchAr: 'فرع INV1', branchEn: null },
    });
    expect(doc?.lines).toEqual([
      { nameAr: 'عباية', nameEn: 'Abaya', design: null, rush: false, quantity: 1, unitPrice: ABAYA, total: ABAYA, unitNet: ABAYA - ABAYA_VAT, vat: ABAYA_VAT, net: ABAYA - ABAYA_VAT },
    ]);
    // The QR code: seller, VAT number, time, total and VAT (Security Features Implementation Standards, 4.1).
    expect([...(readZatcaQr(doc?.qr ?? '')?.entries() ?? [])]).toEqual([
      [1, 'محل INV1'],
      [2, VAT_NUMBER],
      [3, qrTimestamp(o.createdAt)],
      [4, sar(ABAYA)],
      [5, sar(ABAYA_VAT)],
    ]);
    // Typed in lower case and Arabic digits, it is the same invoice.
    const arabic = number.toLowerCase().replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d);
    expect((await invoiceDocument(reception, arabic))?.id).toBe(doc?.id);

    // On the timeline and in the audit log.
    expect(o.events.filter((e) => e.detail.kind === 'invoiced').map((e) => e.detail)).toEqual([{ kind: 'invoiced', number: numberIn(number), invoiceKind: 'simplified' }]);
    const log = await withTenant(shop.tenantId, (tx) => tx.auditLog.findFirstOrThrow({ where: { action: 'invoice.issued', entityId: o.id } }));
    expect(log).toMatchObject({ actorId: reception.staffId, after: { number, kind: 'simplified', total: ABAYA } });

    // The next invoice has the next number.
    const next = await abayaOrder(await newCustomer());
    expect(numberIn(next.invoices[0]?.number)).toBe(numberIn(number) + 1);
  });

  it('give a company account its tax invoice, with its name and address, once its address is known', async () => {
    const company = await newCustomer({ company: { vatNumber: '310000000000003', address: null, poNumber: 'PO-77' } });
    const o = await abayaOrder(company, null);
    expect(o.invoices).toEqual([]);
    expect(o.invoiceGaps).toEqual(['buyerAddress']);
    expect(await issueOrderInvoice(reception, o.id)).toEqual({ ok: false, reason: 'gaps', gaps: ['buyerAddress'] });

    await withTenant(shop.tenantId, (tx) => tx.customer.update({ where: { id: company.customerId }, data: { address: COMPANY_ADDRESS } }));
    expect((await getOrder(owner, String(o.number)))?.invoiceGaps).toEqual([]);
    await expect(issueOrderInvoice(driver, o.id)).rejects.toBeInstanceOf(PermissionError);
    await expect(issueOrderInvoice(tailor, o.id)).rejects.toBeInstanceOf(PermissionError);
    expect(await issueOrderInvoice(foreign, o.id)).toEqual({ ok: false, reason: 'notFound' });
    const issued = await issueOrderInvoice(reception, o.id);
    expect(issued).toEqual({ ok: true, number: expect.any(Number) });
    expect(await issueOrderInvoice(reception, o.id)).toEqual({ ok: false, reason: 'invoiced' });

    const view = await getOrder(owner, String(o.number));
    expect(view?.invoiceGaps).toBeNull();
    expect(view?.invoices.map((i) => [i.number, i.type, i.kind])).toEqual([[`INV-${issued.ok ? issued.number : 0}`, 'invoice', 'standard']]);
    const doc = await invoiceDocument(owner, view?.invoices[0]?.number ?? '');
    expect(doc?.buyer).toEqual({ name: 'شركة الاختبار', vatNumber: '310000000000003', address: COMPANY_ADDRESS, poNumber: 'PO-77', crNumber: null, national: null });
    // Issued now, not when the order was taken.
    expect(doc?.issuedAt.getTime()).toBeGreaterThan(o.createdAt.getTime());
  });

  it('wait for the showroom’s address and the shop’s VAT number', async () => {
    const room = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض بلا عنوان', kind: 'showroom' } }))).id;
    const o = await abayaOrder(await newCustomer(), null, room);
    expect(o.invoices).toEqual([]);
    expect(o.invoiceGaps).toEqual(['address']);
    expect(await issueOrderInvoice(owner, o.id)).toEqual({ ok: false, reason: 'gaps', gaps: ['address'] });

    await withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { vatNumber: null } }));
    try {
      expect((await getOrder(owner, String(o.number)))?.invoiceGaps).toEqual(['vatNumber', 'address']);
      expect((await invoiceMonth(owner, null)).vat).toBe('unsaid');
    } finally {
      await withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { vatNumber: VAT_NUMBER } }));
    }

    // With its address, the showroom's invoice carries it.
    await withTenant(shop.tenantId, (tx) => tx.branch.update({ where: { id: room }, data: { address: COMPANY_ADDRESS } }));
    const issued = await issueOrderInvoice(reception, o.id);
    expect(issued.ok).toBe(true);
    const doc = await invoiceDocument(owner, `INV-${issued.ok ? issued.number : 0}`);
    expect(doc?.seller).toMatchObject({ address: COMPANY_ADDRESS, branchAr: 'معرض بلا عنوان' });
  });

  it('are never changed: a cancelled order gives back what was paid, and a credit note cancels its invoice', async () => {
    const o = await abayaOrder(await newCustomer());
    const invoice = o.invoices[0];
    if (!invoice) throw new Error('no invoice');
    expect(await cancelOrder(reception, o.id, { reason: 'غيّر رأيه', refund: null })).toEqual({ ok: false, reason: 'changed' });
    expect(await cancelOrder(reception, o.id, { reason: 'غيّر رأيه', refund: { amount: 10_000, method: 'cheque' } })).toEqual({ ok: false, reason: 'method' });
    const done = await cancelOrder(reception, o.id, { reason: 'غيّر رأيه', refund: { amount: 10_000, method: 'cash' } });
    expect(done).toEqual({ ok: true, refunded: 10_000, creditNote: expect.any(Number) });
    const note = `CN-${done.ok ? done.creditNote : 0}`;

    const view = await getOrder(owner, String(o.number));
    expect(view).toMatchObject({ paid: 0, balance: 0, invoiceGaps: null });
    expect(view?.payments.map((p) => [p.kind, p.method, p.amount])).toEqual([
      ['deposit', 'cash', 10_000],
      ['refund', 'cash', -10_000],
    ]);
    expect(view?.invoices.map((i) => [i.number, i.type, i.total, i.reason, i.credits, i.creditedBy])).toEqual([
      [invoice.number, 'invoice', ABAYA, null, null, note],
      [note, 'credit_note', ABAYA, 'غيّر رأيه', invoice.number, null],
    ]);
    const doc = await invoiceDocument(reception, note);
    expect(doc).toMatchObject({ type: 'credit_note', kind: 'simplified', total: ABAYA, vat: ABAYA_VAT, reason: 'غيّر رأيه', credits: { number: invoice.number, issuedAt: invoice.issuedAt } });
    expect(readZatcaQr(doc?.qr ?? '')?.get(4)).toBe(sar(ABAYA));
    expect(view?.events.map((e) => e.detail.kind)).toEqual(expect.arrayContaining(['refunded', 'credited', 'cancelled']));
    expect(await issueOrderInvoice(reception, o.id)).toEqual({ ok: false, reason: 'cancelled' });

    // The app may not change or delete an invoice, nor cancel one twice.
    await expect(withTenant(shop.tenantId, (tx) => tx.invoice.update({ where: { id: invoice.id }, data: { total: 1 } }))).rejects.toThrow();
    await expect(withTenant(shop.tenantId, (tx) => tx.invoice.delete({ where: { id: invoice.id } }))).rejects.toThrow();
    await expect(
      withTenant(shop.tenantId, (tx) =>
        tx.invoice.create({
          data: {
            type: 'credit_note',
            kind: 'simplified',
            number: 999_999,
            orderId: o.id,
            branchId: shop.branchId,
            invoiceId: invoice.id,
            reason: 'مرة أخرى',
            net: 1,
            vat: 0,
            total: 1,
            seller: {},
            lines: [],
            qr: 'AQ==',
            staffId: shop.staffId,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it('cancel an unpaid order’s invoice too, with nothing given back', async () => {
    const o = await abayaOrder(await newCustomer(), null);
    expect(await cancelOrder(owner, o.id, { reason: 'سُجّل خطأ', refund: null })).toEqual({ ok: true, refunded: 0, creditNote: expect.any(Number) });
    expect((await getOrder(owner, String(o.number)))?.payments).toEqual([]);
  });

  it('open by their number, for those who open orders, in their own shop', async () => {
    await expect(invoiceDocument(tailor, 'INV-1')).rejects.toBeInstanceOf(PermissionError);
    for (const typed of ['INV-0', 'X-1', 'INV-999999', '']) expect(await invoiceDocument(reception, typed)).toBeNull();
    // Each shop has its own INV-1.
    expect((await invoiceDocument(owner, 'INV-1'))?.order.id).toBe(shop.orderId);
    expect((await invoiceDocument(foreign, 'INV-1'))?.order.id).toBe(other.orderId);
    expect(await invoiceDocument(foreign, 'INV-2')).toBeNull();
  });
});

describe('the month’s invoices in Finance', () => {
  it('lists them, newest first, with their sums, for the owner only', async () => {
    await expect(invoiceMonth(reception, null)).rejects.toBeInstanceOf(PermissionError);
    await expect(monthDocuments(reception, today().slice(0, 7))).rejects.toBeInstanceOf(PermissionError);
    const month = await invoiceMonth(owner, null);
    expect(month).toMatchObject({ month: today().slice(0, 7), vat: 'registered' });
    expect(month.months[0]).toBe(month.month);

    const invoices = month.rows.filter((r) => r.type === 'invoice');
    const notes = month.rows.filter((r) => r.type === 'credit_note');
    const sum = (rows: typeof month.rows) => ({
      count: rows.length,
      net: rows.reduce((s, r) => s + r.net, 0),
      vat: rows.reduce((s, r) => s + r.vat, 0),
      total: rows.reduce((s, r) => s + r.total, 0),
    });
    expect(month.invoiced).toEqual(sum(invoices));
    expect(month.credited).toEqual(sum(notes));
    expect(notes.length).toBeGreaterThanOrEqual(2);
    const times = month.rows.map((r) => r.issuedAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    // A cancelled invoice names its credit note, which names it back.
    for (const n of notes) expect(invoices.find((i) => i.number === n.credits)?.creditedBy).toBe(n.number);
    // An invoice shows what its order has had paid; a company's is listed under the company's name.
    expect(invoices.every((i) => typeof i.paid === 'number')).toBe(true);
    expect(notes.every((n) => n.paid === null)).toBe(true);
    expect(invoices.find((i) => i.kind === 'standard')?.customerName).toBe('شركة الاختبار');

    // Another month has none; the archive has the same documents, oldest first.
    expect((await invoiceMonth(owner, '2020-01')).rows).toEqual([]);
    expect((await invoiceMonth(owner, 'not-a-month')).month).toBe(month.month);
    expect((await monthDocuments(owner, month.month)).map((d) => d.number)).toEqual(month.rows.map((r) => r.number).reverse());
  });

  it('come a page at a time in a busy month, whose sums and whose archive have them all', async () => {
    // Last month of the other shop: its one invoice, 150 times over, three of them in the same moment.
    const last = monthAfter(today().slice(0, 7), -1), at = new Date(`${last}-10T09:00:00Z`).getTime(), extra = 150;
    await asOwner(async (c) => {
      const moments = Array.from({ length: extra }, (_, i) => new Date(at + Math.max(0, i - 2) * 60_000).toISOString());
      await c.query(`INSERT INTO invoices SELECT (jsonb_populate_record(i, jsonb_build_object('id', gen_random_uuid(), 'number', 5000 + m.n, 'issued_at', m.at))).* FROM invoices i, unnest($2::timestamptz[]) WITH ORDINALITY m(at, n) WHERE i.tenant_id = $1 AND i.number = 1 AND i.type = 'invoice'`, [other.tenantId, moments]);
    });
    const one = await invoiceDocument(foreign, 'INV-1'), first = await invoiceMonth(foreign, last), second = await invoiceMonth(foreign, last, first.older);
    expect([first.rows.length, first.older, second.rows.length, second.older]).toEqual([INVOICES_PAGE, first.rows.at(-1)?.id, extra - INVOICES_PAGE, null]);
    expect(first.invoiced).toEqual({ count: extra, net: extra * (one?.net ?? 0), vat: extra * (one?.vat ?? 0), total: extra * (one?.total ?? 0) });
    expect([second.invoiced, second.credited.count]).toEqual([first.invoiced, 0]);
    // Each once, the latest first, and as many in the archive.
    const numbers = [...first.rows, ...second.rows].map((r) => r.number);
    expect(new Set(numbers).size).toBe(extra);
    expect((await monthDocuments(foreign, last)).map((d) => d.number)).toEqual([...numbers].reverse());
    // One that isn't there, or is another shop's, starts from the latest.
    for (const id of ['x', shop.orderId, (await invoiceMonth(owner, null)).rows[0]!.id]) expect((await invoiceMonth(foreign, last, id)).rows[0]?.id).toBe(first.rows[0]?.id);
  });
});

describe('the customer’s link (rule 11)', () => {
  it('goes with the confirmation, then with the thank-you at the handover, and opens without signing in, never with staff names or notes', async () => {
    const person = await newCustomer();
    const o = await abayaOrder(person);
    // The confirmation carries the order's link: where the order is while it is made.
    expect(await sendQueued(shop.tenantId)).toContain('sent');
    const token = await tokenSentTo(person.mobile);
    const promised = await openReceipt(token);
    expect(promised).toMatchObject({ state: 'open', order: { number: o.number, stage: 'new', late: false, pickupCode: null, balance: ABAYA - 10_000, promisedOn: o.promisedOn } });
    // It lasts 90 days past the promised day.
    expect(promised?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 96 * DAY_MS);
    await ready(o.id);
    expect(await openReceipt(token)).toMatchObject({ order: { stage: 'ready', pickupCode: o.pickupCode } });

    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA - 10_000, method: 'cash' }))).toMatchObject({ ok: true, receipt: 'queued' });
    expect(await sendQueued(shop.tenantId)).toEqual(['sent']);
    // The thank-you carries the same link, the receipt now, for 90 days from the handover.
    expect(await tokenSentTo(person.mobile)).toBe(token);
    const page = await openReceipt(token);
    expect(page).toMatchObject({ state: 'open', shop: { nameAr: 'محل INV1', isDemo: false }, order: { number: o.number, total: ABAYA, paid: ABAYA, balance: 0, stage: 'done', pickupCode: null } });
    expect(page?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 89 * DAY_MS);
    expect(page?.order?.documents.map((d) => d.number)).toEqual(o.invoices.map((i) => i.number));
    expect(page?.order?.payments.map((p) => [p.kind, p.amount])).toEqual([
      ['deposit', 10_000],
      ['payment', ABAYA - 10_000],
    ]);
    const shown = JSON.stringify(page);
    for (const hidden of ['موظف', 'تضييق الأكمام', 'staff']) expect(shown).not.toContain(hidden);
    // The order page sees that it was opened, and both messages.
    const view = await getOrder(owner, String(o.number));
    expect(view?.receiptLink).toMatchObject({ state: 'open', openedAt: expect.any(Date) });
    expect(view?.messages.map((m) => [m.kind, m.status])).toEqual([
      ['delivered', 'sent'],
      ['confirmed', 'sent'],
    ]);

    // Its documents open by their number: only this order's.
    expect((await linkDocument(token, o.invoices[0]?.number ?? ''))?.order.number).toBe(o.number);
    expect(await linkDocument(token, 'INV-1')).toBeNull();
    expect(await openReceipt('x'.repeat(43))).toBeNull();
    expect(await openReceipt('short')).toBeNull();

    // Sent again from the order page, once a minute has passed: a new link, and the one before stops.
    expect(await sendOrderLink(reception, o.id)).toMatchObject({ ok: false, reason: 'tooSoon', seconds: expect.any(Number) });
    await withTenant(shop.tenantId, (tx) => tx.orderLink.updateMany({ where: { orderId: o.id }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } }));
    await expect(sendOrderLink(tailor, o.id)).rejects.toBeInstanceOf(PermissionError);
    expect(await sendOrderLink(foreign, o.id)).toEqual({ ok: false, reason: 'notFound' });
    expect(await sendOrderLink(driver, o.id)).toEqual({ ok: true, kind: 'delivered', byHand: false });
    expect(await sendQueued(shop.tenantId)).toEqual(['sent']);
    const fresh = await tokenSentTo(person.mobile);
    expect(fresh).not.toBe(token);
    expect(await openReceipt(token)).toMatchObject({ state: 'stopped', order: null });
    expect(await linkDocument(token, o.invoices[0]?.number ?? '')).toBeNull();

    // Stopped from the order page, e.g. sent to the wrong number.
    expect(await stopReceipt(reception, o.id)).toEqual({ ok: true });
    expect(await openReceipt(fresh)).toMatchObject({ state: 'stopped', order: null });
    expect(await stopReceipt(reception, o.id)).toEqual({ ok: false, reason: 'noLink' });
    const kinds = (await getOrder(owner, String(o.number)))?.events.map((e) => e.detail.kind) ?? [];
    expect(kinds.filter((k) => k === 'receipt_sent')).toHaveLength(1);
    expect(kinds).toContain('receipt_stopped');
  });

  it('expires after 90 days', async () => {
    const person = await newCustomer();
    const o = await abayaOrder(person, { amount: ABAYA, method: 'mada' });
    await ready(o.id);
    expect(await handOver(reception, o.id, hand(o.pickupCode))).toMatchObject({ ok: true, owed: 0, receipt: 'queued' });
    await sendQueued(shop.tenantId);
    const token = await tokenSentTo(person.mobile);
    await withTenant(shop.tenantId, (tx) =>
      tx.orderLink.updateMany({ where: { orderId: o.id }, data: { createdAt: new Date(Date.now() - 91 * DAY_MS), expiresAt: new Date(Date.now() - DAY_MS) } }),
    );
    expect(await openReceipt(token)).toMatchObject({ state: 'expired', order: null });
    expect((await getOrder(owner, String(o.number)))?.receiptLink?.state).toBe('expired');
    expect(await stopReceipt(reception, o.id)).toEqual({ ok: false, reason: 'noLink' });
  });

  it('is not sent to a customer without a mobile number, or who takes the printed receipt', async () => {
    for (const [over, reason] of [
      [{ mobile: null }, 'noMobile'],
      [{ channel: 'receipt' }, 'noMessages'],
    ] as const) {
      const o = await abayaOrder(await newCustomer(over));
      await ready(o.id);
      expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA - 10_000, method: 'cash' }))).toMatchObject({ ok: true, receipt: 'none' });
      expect(await sendOrderLink(reception, o.id)).toEqual({ ok: false, reason });
      const view = await getOrder(owner, String(o.number));
      expect(view?.receiptLink).toBeNull();
      expect(view?.messages).toEqual([]);
    }
  });
});

describe('deleting a customer who has orders', () => {
  it('waits until none is open and nothing is owed, then keeps the orders and invoices without the customer’s details', async () => {
    const company = await newCustomer({ company: { vatNumber: null, address: COMPANY_ADDRESS, poNumber: null } });
    const first = await abayaOrder(company);
    const second = await abayaOrder(company, null);
    expect(await customerDeletion(owner, company.customerId)).toEqual({ orders: 2, open: 2, owed: 0 });
    expect(await deleteCustomer(owner, company.customerId)).toEqual({ ok: false, reason: 'openOrders', count: 2 });

    // One cancelled, its deposit given back; the other handed over with a balance owed.
    expect(await cancelOrder(reception, first.id, { reason: 'ألغت الشركة الطلب', refund: { amount: 10_000, method: 'bank_transfer' } })).toMatchObject({ ok: true });
    await ready(second.id);
    expect(await handOver(reception, second.id, hand(second.pickupCode, { paid: 6_000, method: 'cash', owe: true }))).toMatchObject({ ok: true, receipt: 'queued' });
    await sendQueued(shop.tenantId);
    const token = await tokenSentTo(company.mobile);
    expect(await customerDeletion(owner, company.customerId)).toEqual({ orders: 2, open: 0, owed: ABAYA - 6_000 });
    expect(await deleteCustomer(owner, company.customerId)).toEqual({ ok: false, reason: 'owed', amount: ABAYA - 6_000 });
    expect(await recordPayment(reception, second.id, ABAYA - 6_000, 'mada')).toMatchObject({ ok: true, balance: 0 });

    await expect(deleteCustomer(reception, company.customerId)).rejects.toBeInstanceOf(PermissionError);
    expect(await deleteCustomer(foreign, company.customerId)).toEqual({ ok: false, reason: 'notFound' });
    expect(await deleteCustomer(owner, company.customerId)).toEqual({ ok: true, kept: 2 });
    expect(await deleteCustomer(owner, company.customerId)).toEqual({ ok: false, reason: 'notFound' });
    expect(await getCustomer(owner, company.customerId)).toBeNull();
    expect(await customerDeletion(owner, company.customerId)).toBeNull();
    expect((await searchCustomers(owner, company.mobile ?? '')).items).toEqual([]);

    // The orders stay with their money and invoices, without the customer's name, number, measurements or notes.
    const kept = await getOrder(owner, String(second.number));
    expect(kept).toMatchObject({ paid: ABAYA, balance: 0, customer: { name: '—', mobile: null, notes: null, deleted: true }, profile: { name: '—' } });
    expect(kept?.items.map((i) => [i.note, i.measurements])).toEqual([[null, null]]);
    expect(kept?.invoices.map((i) => i.type)).toEqual(['invoice']);
    expect((await getOrder(owner, String(first.number)))?.invoices.map((i) => i.type)).toEqual(['invoice', 'credit_note']);
    // A company's tax invoice keeps its name and address, as the law asks; its receipt link is gone.
    expect((await invoiceDocument(owner, kept?.invoices[0]?.number ?? ''))?.buyer).toMatchObject({ name: 'شركة الاختبار', address: COMPANY_ADDRESS });
    expect(await openReceipt(token)).toBeNull();
    // No new order for them, and the audit log says how many orders were kept.
    await expect(
      createOrder(reception, {
        customerId: company.customerId,
        profileId: company.profileId,
        branchId: shop.branchId,
        source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
        quantity: 1,
        rush: false,
        note: null,
        promisedOn: addDays(today(), 7),
        shownTotal: ABAYA,
        deposit: null,
        fitting: null,
        delivery: null,
      }),
    ).resolves.toMatchObject({ ok: false });
    const log = await withTenant(shop.tenantId, (tx) => tx.auditLog.findFirstOrThrow({ where: { action: 'customer.deleted', entityId: company.customerId } }));
    expect(log).toMatchObject({ actorId: owner.staffId, after: { ordersKept: 2 } });
  });
});
