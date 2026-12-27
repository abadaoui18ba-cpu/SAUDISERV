/**
 * E-invoicing with ZATCA through the real services, as the app's database role, against a stand-in
 * for ZATCA (tests/support/zatca.ts): connecting a showroom, the invoices' chain, what is reported,
 * cleared, refused or held, ZATCA not answering, and what the customer may be given.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { riyadhStamp } from '@/domain/invoice';
import { itemPrice } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { saveDirectGarment } from '@/server/catalog';
import { taxDocument } from '@/server/documents/tax-documents';
import { invoiceDocument } from '@/server/invoices';
import { deliverEvent } from '@/server/modules/delivery';
import { attention, einvDetail, einvList, einvOverview, einvXml, fixInvoice, noteInvoice, sendWaiting, sweepUnits } from '@/server/modules/einv/documents';
import { connectUnit, connectView } from '@/server/modules/einv/units';
import { ModuleOffError, switchModule } from '@/server/modules/gate';
import { cancelOrder, createOrder, getOrder } from '@/server/orders';
import { PermissionError, type Viewer } from '@/server/permissions';
import { linkDocument } from '@/server/receipts';
import { saveCustomer } from '@/server/customers';
import { withTenant } from '@/server/tenant';
import { hashedAgain, OTP, startZatca, type FakeZatca } from '../support/zatca';
import { asOwner, createShop, dropShops, type TestShop } from './helpers';

let zatca: FakeZatca;
const shops: string[] = [];
beforeAll(async () => {
  zatca = await startZatca();
  Object.assign(process.env, { ZATCA_ENV: 'sandbox', EINV_KEY_SECRET: 'a secret of the tests, long enough to seal', ZATCA_URL: zatca.url });
});
afterAll(async () => {
  await dropShops(shops);
  await zatca.close();
});

const ADDRESS = { building: '1234', street: 'طريق الملك فهد', district: 'العليا', city: 'الرياض', postalCode: '12211' };
const COMPANY = { vatNumber: '300000000000103', crNumber: '', address: { building: '7000', street: 'التخصصي', district: 'المعذر', city: 'الرياض', postalCode: '12711' } };

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  abaya: string;
}

async function newShop(label: string, connected = true): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return {
      userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role,
      branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false,
    };
  };
  const owner = await viewer('owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error('garment');
  await withTenant(shop.tenantId, async (tx) => {
    await tx.tenant.update({ where: { id: shop.tenantId }, data: { vatNumber: '300000000000003', crNumber: '1010000000' } });
    await tx.branch.update({ where: { id: shop.branchId }, data: { address: 'حي العليا، الرياض' } });
  });
  const made = { ...shop, owner, reception: await viewer('reception'), abaya: garment.id };
  if (connected) {
    expect(await switchModule(owner, 'einv', true)).toEqual({ ok: true });
    expect(await connectUnit(owner, shop.branchId, { otp: OTP, address: ADDRESS })).toEqual({ ok: true, renewed: false });
  }
  return made;
}

/** Takes an abaya order; returns it and its invoice's number. */
async function sell(shop: Shop, who: { customerId: string; profileId: string } = shop): Promise<{ orderId: string; number: string; invoiceId: string }> {
  const total = itemPrice({ base: 36_000, addOns: [], quantity: 1, rush: false, rushPercent: 30, free: false }).total;
  const taken = await createOrder(shop.reception, {
    customerId: who.customerId, profileId: who.profileId, branchId: shop.branchId, source: { kind: 'garment', garmentTypeId: shop.abaya, addOnIds: [] },
    quantity: 1, rush: false, note: null, promisedOn: addDays(riyadhDay(new Date()), 10), shownTotal: total, deposit: { amount: 10_000, method: 'cash' }, fitting: null, delivery: null,
  });
  if (!taken.ok) throw new Error(JSON.stringify(taken));
  const invoice = await withTenant(shop.tenantId, (tx) => tx.invoice.findFirstOrThrow({ where: { orderId: taken.id, type: 'invoice' }, select: { id: true, number: true } }));
  return { orderId: taken.id, number: `INV-${invoice.number}`, invoiceId: invoice.id };
}

async function company(shop: Shop): Promise<{ customerId: string; profileId: string }> {
  return withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({ data: { name: 'شركة الاختبار', nameKey: 'شركة الاختبار', homeBranchId: shop.branchId, isCompany: true, address: 'حي المعذر، الرياض' } });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'مقاس ٥٢', relation: 'size' } });
    const mm = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', ...mm } });
    return { customerId: customer.id, profileId: profile.id };
  });
}

/** What the worker does with the queue: hands over the events, then sends. */
async function work(shop: Shop): Promise<{ again: number } | null> {
  const events = await withTenant(shop.tenantId, (tx) => tx.shopEvent.findMany({ where: { kind: 'invoice.issued', takes: { none: {} } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true } }));
  for (const e of events) await deliverEvent(shop.tenantId, e.id);
  return sendWaiting(shop.tenantId, await unitOf(shop));
}
const unitOf = (shop: Shop) => withTenant(shop.tenantId, async (tx) => (await tx.einvUnit.findFirstOrThrow({ where: { environment: 'sandbox' }, select: { id: true } })).id);
const detail = async (shop: Shop, number: string) => {
  const found = await einvDetail(shop.owner, number);
  if (!found) throw new Error(`no ${number}`);
  return found;
};
const chain = (shop: Shop) => withTenant(shop.tenantId, (tx) => tx.einvDocument.findMany({ where: { unit: { environment: 'sandbox' } }, orderBy: { counter: 'asc' }, select: { counter: true, hash: true, previousHash: true, xml: true, uuid: true } }));

describe('connecting a showroom', () => {
  it('is the owner’s, once the section is on, with what ZATCA needs, and keeps nothing when it fails', async () => {
    const shop = await newShop('ربط', false);
    const connect = (viewer: Viewer, otp = OTP, address = ADDRESS) => connectUnit(viewer, shop.branchId, { otp, address });
    await expect(connect(shop.owner)).rejects.toThrow(ModuleOffError);
    expect(await switchModule(shop.owner, 'einv', true)).toEqual({ ok: true });
    await expect(connect(shop.reception)).rejects.toThrow(PermissionError);
    expect(await connect(shop.owner, '12')).toEqual({ ok: false, reason: 'badOtp' });
    expect(await connect(shop.owner, OTP, { ...ADDRESS, building: '12', city: '' })).toEqual({ ok: false, reason: 'address', wrong: ['building', 'city'] });
    expect(await connect(shop.owner, '654321')).toEqual({ ok: false, reason: 'otpRefused' });
    await withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { crNumber: null } }));
    expect(await connect(shop.owner)).toEqual({ ok: false, reason: 'gaps', gaps: ['crNumber'] });
    await withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { crNumber: '1010000000' } }));

    zatca.answer = () => 'drop';
    expect(await connect(shop.owner)).toEqual({ ok: false, reason: 'offline' });
    zatca.answer = () => ({ status: 400, body: { validationResults: { errorMessages: [{ code: 'BR-KSA-08', message: 'no' }], warningMessages: [] } } });
    expect(await connect(shop.owner)).toEqual({ ok: false, reason: 'refused', codes: ['BR-KSA-08'] });
    zatca.answer = null;
    expect((await connectView(shop.owner, shop.branchId))?.state).toBe('notConnected');
    // While a showroom isn't connected, the section can be switched off again.
    expect(await switchModule(shop.owner, 'einv', false)).toEqual({ ok: true });
    expect(await switchModule(shop.owner, 'einv', true)).toEqual({ ok: true });

    const before = zatca.received.length;
    expect(await connect(shop.owner)).toEqual({ ok: true, renewed: false });
    expect(zatca.received.slice(before).map((r) => r.path)).toEqual(Array(6).fill('/compliance/invoices'));
    const view = await connectView(shop.owner, shop.branchId);
    expect(view).toMatchObject({ state: 'connected', unit: { counter: 0, address: ADDRESS }, addressText: expect.stringContaining('1234') });
    expect(await switchModule(shop.owner, 'einv', false)).toEqual({ ok: false, reason: 'inUse' });
  });

  it('seals the key: the database alone has none, nor its secret', async () => {
    const shop = await newShop('ختم');
    const row = await asOwner(async (c) => {
      await c.query("SELECT set_config('app.tenant_id', $1, false)", [shop.tenantId]);
      return (await c.query<{ text: string }>("SELECT row_to_json(u)::text AS text FROM einv_units u WHERE environment = 'sandbox' AND tenant_id = $1", [shop.tenantId])).rows[0]!.text;
    });
    expect(row).not.toContain('PRIVATE KEY');
    expect(row).not.toMatch(/secret-\d/);
  });

  it('is renewed with the counter and the chain going on, and stamps what an ended certificate held', async () => {
    const shop = await newShop('تجديد');
    const first = await sell(shop);
    expect(await work(shop)).toBeNull();
    await withTenant(shop.tenantId, (tx) => tx.einvUnit.updateMany({ where: { environment: 'sandbox' }, data: { expiresAt: new Date(Date.now() - 1000) } }));
    const second = await sell(shop);
    await work(shop);
    expect(await detail(shop, second.number)).toMatchObject({ state: 'held', code: 'CERTIFICATE', documents: [] });
    expect((await withTenant(shop.tenantId, (tx) => attention(tx, new Date()))).map((a) => a.key)).toEqual(['einvExpired', 'einvNeeds']);
    expect(await connectUnit(shop.owner, shop.branchId, { otp: OTP, address: ADDRESS })).toEqual({ ok: true, renewed: true });
    expect(await work(shop)).toBeNull();
    expect((await detail(shop, second.number)).state).toBe('reported');
    const [a, b] = await chain(shop);
    expect(b).toMatchObject({ counter: 2, previousHash: a!.hash });
    expect((await detail(shop, first.number)).documents).toHaveLength(1);
  });
});

describe('an invoice of a person', () => {
  it('is printed with ZATCA’s nine-part QR code at once, then reported, each on the one before it', async () => {
    const shop = await newShop('أفراد');
    const [a, b, c] = [await sell(shop), await sell(shop), await sell(shop)];
    // The printer comes before the worker: the copy is stamped then, and only once.
    const paper = await invoiceDocument(shop.reception, c.number);
    expect(paper).toMatchObject({ uncleared: false, seller: { address: expect.stringContaining('12211') } });
    expect(Buffer.from(paper!.qr, 'base64')[0]).toBe(1);
    expect(paper!.qr.length).toBeGreaterThan(300);
    expect(await work(shop)).toBeNull();
    for (const x of [a, b, c]) expect((await detail(shop, x.number)).state).toBe('reported');
    expect((await invoiceDocument(shop.reception, c.number))!.qr).toBe(paper!.qr);
    const documents = await chain(shop);
    expect(documents.map((d) => d.counter)).toEqual([1, 2, 3]);
    documents.forEach((d, i) => {
      expect(hashedAgain(d.xml)).toBe(d.hash);
      if (i) expect(d.previousHash).toBe(documents[i - 1]!.hash);
    });
    expect((await einvXml(shop.owner, a.number))!.xml).toContain('<cbc:ID>' + a.number);
    // A second hand-over of everything changes nothing.
    await withTenant(shop.tenantId, (tx) => noteInvoice(tx, a.invoiceId, new Date()));
    expect(await chain(shop)).toHaveLength(3);
  });

  it('cancelled, reports its credit note, which names the invoice and the reason', async () => {
    const shop = await newShop('إشعار');
    const { orderId } = await sell(shop);
    expect(await cancelOrder(shop.owner, orderId, { reason: 'ألغى العميل', refund: { amount: 10_000, method: 'cash' } })).toMatchObject({ ok: true });
    expect(await work(shop)).toBeNull();
    const { rows } = await einvList(shop.owner, 'notes', 1);
    expect(rows).toMatchObject([{ type: 'credit_note', state: 'reported' }]);
  });

  it('issued before its showroom was connected, stays as it was', async () => {
    const shop = await newShop('قبل', false);
    const { number, invoiceId } = await sell(shop);
    expect(await switchModule(shop.owner, 'einv', true)).toEqual({ ok: true });
    expect(await connectUnit(shop.owner, shop.branchId, { otp: OTP, address: ADDRESS })).toMatchObject({ ok: true });
    await withTenant(shop.tenantId, (tx) => noteInvoice(tx, invoiceId, new Date()));
    expect(await einvDetail(shop.owner, number)).toBeNull();
    expect((await invoiceDocument(shop.reception, number))!.uncleared).toBe(false);
  });

  it('that no event brought is found within the hour: the server ran an earlier version for a while', async () => {
    const shop = await newShop('نسخة سابقة', false);
    const before = await sell(shop);
    expect(await switchModule(shop.owner, 'einv', true)).toEqual({ ok: true });
    expect(await connectUnit(shop.owner, shop.branchId, { otp: OTP, address: ADDRESS })).toEqual({ ok: true, renewed: false });
    const missed = [await sell(shop), await sell(shop, await company(shop))];
    await asOwner(async (c) => {
      await c.query("SELECT set_config('app.tenant_id', $1, false)", [shop.tenantId]);
      await c.query("DELETE FROM shop_events WHERE tenant_id = $1 AND kind = 'invoice.issued'", [shop.tenantId]);
    });
    expect(await work(shop)).toBeNull();
    expect(await einvDetail(shop.owner, missed[0]!.number)).toBeNull();

    await sweepUnits(shop.tenantId);
    await sweepUnits(shop.tenantId);
    expect((await chain(shop)).map((d) => d.counter)).toEqual([1]);
    expect(await work(shop)).toBeNull();
    expect((await detail(shop, missed[0]!.number)).state).toBe('reported');
    expect(await detail(shop, missed[1]!.number)).toMatchObject({ state: 'held', code: 'BUYER' });
    // The one from before the connection stays as it was.
    expect(await einvDetail(shop.owner, before.number)).toBeNull();
  });

  it('stamped by many at once, never shares a number or breaks the chain', async () => {
    const shop = await newShop('زحام');
    const sold = [];
    for (let i = 0; i < 5; i += 1) sold.push(await sell(shop));
    await Promise.all([...sold, ...sold.slice().reverse()].map((s) => invoiceDocument(shop.reception, s.number)));
    const documents = await chain(shop);
    expect(documents.map((d) => d.counter)).toEqual([1, 2, 3, 4, 5]);
    documents.slice(1).forEach((d, i) => expect(d.previousHash).toBe(documents[i]!.hash));
    const unit = await unitOf(shop);
    const before = zatca.received.length;
    // Two workers at once: each document goes once.
    await Promise.all([sendWaiting(shop.tenantId, unit), sendWaiting(shop.tenantId, unit)]);
    expect(zatca.received.slice(before)).toHaveLength(5);
  });
});

describe('an invoice of a company', () => {
  it('waits for the company’s details, then for ZATCA, before anyone can hand it over', async () => {
    const shop = await newShop('شركات');
    const buyer = await company(shop);
    const [one, two] = [await sell(shop, buyer), await sell(shop, buyer)];
    await work(shop);
    expect(await detail(shop, one.number)).toMatchObject({ state: 'held', code: 'BUYER', buyer: { missing: ['buyerNumber', 'buyerAddress'] } });
    const token = randomBytes(32).toString('base64url');
    await withTenant(shop.tenantId, (tx) =>
      tx.orderLink.create({ data: { tokenHash: createHash('sha256').update(token).digest('hex'), orderId: one.orderId, createdById: shop.staffId, expiresAt: new Date(Date.now() + 86_400_000) } }),
    );
    expect(await linkDocument(token, one.number)).toBeNull();
    const paper = (await invoiceDocument(shop.reception, one.number))!;
    expect(paper.uncleared).toBe(true);
    const { source } = await taxDocument(paper);
    expect(source).toContain('Not cleared by ZATCA yet');
    expect(source).not.toContain('class="qr"');
    expect(await einvXml(shop.owner, one.number)).toBeNull();
    expect((await getOrder(shop.owner, String((await detail(shop, one.number)).orderNumber)))?.invoices[0]?.einv).toBe('held');

    await expect(fixInvoice(shop.reception, one.number, COMPANY)).rejects.toThrow(PermissionError);
    expect(await fixInvoice(shop.owner, one.number, { ...COMPANY, vatNumber: '' })).toEqual({ ok: false, reason: 'details', wrong: ['number'] });
    expect(await fixInvoice(shop.owner, one.number, COMPANY)).toEqual({ ok: true });
    // The other invoice of the company waited for the same details.
    expect((await detail(shop, two.number)).state).toBe('waiting');
    expect((await invoiceDocument(shop.reception, one.number))!.uncleared).toBe(true);
    expect(await linkDocument(token, one.number)).toBeNull();
    expect(await work(shop)).toBeNull();
    for (const x of [one, two]) expect((await detail(shop, x.number)).state).toBe('cleared');
    expect(await linkDocument(token, one.number)).toMatchObject({ number: one.number });
    const cleared = (await invoiceDocument(shop.reception, one.number))!;
    expect(cleared).toMatchObject({ uncleared: false, qr: Buffer.from('cleared by the stand-in').toString('base64'), buyer: { vatNumber: COMPANY.vatNumber, address: expect.stringContaining('7000') } });
    expect((await einvXml(shop.owner, one.number))!.xml).toContain(cleared.qr);

    // Another address typed on the customer's page: its parts are asked for again.
    const c = await withTenant(shop.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: buyer.customerId } }));
    expect(c.nationalAddress).toEqual(COMPANY.address);
    const typed = {
      name: c.name, mobile: c.mobile, homeBranchId: shop.branchId, vip: false, channel: 'whatsapp', language: c.language, marketingConsent: false, notes: null,
      isCompany: true, vatNumber: c.vatNumber, poNumber: null,
    } as const;
    const partsAfter = async (address: string | null) => {
      expect(await saveCustomer(shop.owner, buyer.customerId, { ...typed, vip: true, address })).toMatchObject({ ok: true });
      return (await withTenant(shop.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: buyer.customerId } }))).nationalAddress;
    };
    expect(await partsAfter(c.address)).toEqual(COMPANY.address);
    expect(await partsAfter('حي الملقا، الرياض')).toBeNull();
    // What was cleared stays as it was.
    expect((await invoiceDocument(shop.reception, one.number))!.buyer?.address).toContain('7000');
  });
});

describe('the dates of a company’s invoice', () => {
  /** Two days ago: the invoice, and its showroom connected the day before. */
  async function backdate(shop: Shop, invoiceId: string): Promise<Date> {
    const at = new Date(Date.now() - 2 * 86_400_000);
    await withTenant(shop.tenantId, (tx) => tx.einvUnit.updateMany({ where: { environment: 'sandbox' }, data: { connectedAt: new Date(at.getTime() - 86_400_000) } }));
    await asOwner(async (c) => {
      await c.query("SELECT set_config('app.tenant_id', $1, false)", [shop.tenantId]);
      expect((await c.query('UPDATE invoices SET issued_at = $1 WHERE id = $2', [at, invoiceId])).rowCount).toBe(1);
    });
    return at;
  }
  const today = () => riyadhStamp(new Date()).date;

  it('held at first: it is issued the day it is stamped, and says when the supply was', async () => {
    const shop = await newShop('تاريخ');
    const sold = await sell(shop, await company(shop));
    const at = await backdate(shop, sold.invoiceId);
    await work(shop);
    expect(await fixInvoice(shop.owner, sold.number, COMPANY)).toEqual({ ok: true });
    expect(await work(shop)).toBeNull();
    const { xml, issuedAt } = (await einvXml(shop.owner, sold.number))!;
    expect(xml).toContain(`<cbc:IssueDate>${today()}</cbc:IssueDate>`);
    expect(xml).toContain(`<cbc:ActualDeliveryDate>${riyadhStamp(at).date}</cbc:ActualDeliveryDate>`);
    // The printed copy and the file's name say the same.
    expect(riyadhStamp(issuedAt).date).toBe(today());
    const paper = (await invoiceDocument(shop.reception, sold.number))!;
    expect(paper).toMatchObject({ issuedAt, suppliedAt: at });
    expect((await taxDocument(paper)).source).toContain('Supply date');

    // Its credit note has a date of its own, and the invoice's supply.
    expect(await cancelOrder(shop.owner, sold.orderId, { reason: 'ألغت الشركة', refund: { amount: 10_000, method: 'cash' } })).toMatchObject({ ok: true });
    expect(await work(shop)).toBeNull();
    const [note] = (await einvList(shop.owner, 'notes', 1)).rows;
    expect(note).toMatchObject({ kind: 'standard', state: 'cleared' });
    const noteXml = (await einvXml(shop.owner, note!.number))!.xml;
    expect(noteXml).toContain(`<cbc:IssueDate>${today()}</cbc:IssueDate>`);
    expect(noteXml).toContain(`<cbc:ActualDeliveryDate>${riyadhStamp(at).date}</cbc:ActualDeliveryDate>`);
    expect(await invoiceDocument(shop.reception, note!.number)).toMatchObject({ suppliedAt: null, credits: { number: sold.number, issuedAt } });
  });

  it('a person’s keeps its date, whatever happens to it', async () => {
    const shop = await newShop('تاريخ فرد');
    const sold = await sell(shop);
    const at = await backdate(shop, sold.invoiceId);
    zatca.answer = () => ({ status: 400, body: { validationResults: { errorMessages: [{ code: 'BR-KSA-08', message: 'no' }], warningMessages: [], status: 'ERROR' } } });
    await work(shop);
    zatca.answer = null;
    expect(await fixInvoice(shop.owner, sold.number, null)).toEqual({ ok: true });
    expect(await work(shop)).toBeNull();
    const { xml, issuedAt } = (await einvXml(shop.owner, sold.number))!;
    expect(xml).toContain(`<cbc:IssueDate>${riyadhStamp(at).date}</cbc:IssueDate>`);
    expect(issuedAt).toEqual(at);
    expect(await invoiceDocument(shop.reception, sold.number)).toMatchObject({ issuedAt: at, suppliedAt: null });
  });
});

describe('what ZATCA answers', () => {
  it('that clearance is off: a company’s invoice is reported instead, and can be handed over', async () => {
    const shop = await newShop('بلا اعتماد');
    const buyer = await company(shop);
    const first = await sell(shop, buyer);
    await work(shop);
    expect(await fixInvoice(shop.owner, first.number, COMPANY)).toEqual({ ok: true });
    const before = zatca.received.length;
    zatca.clearance = false;
    try {
      expect(await work(shop)).toBeNull();
    } finally {
      zatca.clearance = true;
    }
    expect(zatca.received.slice(before).map((r) => r.path)).toEqual(['/invoices/clearance/single', '/invoices/reporting/single']);
    expect(await detail(shop, first.number)).toMatchObject({ state: 'reported', code: null });
    const paper = (await invoiceDocument(shop.reception, first.number))!;
    expect(paper.uncleared).toBe(false);
    // ZATCA stamps nothing then: the QR code is the showroom's own.
    expect((await einvXml(shop.owner, first.number))!.xml).toContain(paper.qr);
    // Switched on again, the next one is cleared.
    const second = await sell(shop, buyer);
    expect(await work(shop)).toBeNull();
    expect((await detail(shop, second.number)).state).toBe('cleared');
  });

  it('refuses an invoice: it is put right with a new document and the same number', async () => {
    const shop = await newShop('رفض');
    const { number } = await sell(shop);
    zatca.answer = () => ({ status: 400, body: { validationResults: { errorMessages: [{ code: 'BR-KSA-08', message: 'Seller number' }], warningMessages: [], status: 'ERROR' } } });
    expect(await work(shop)).toBeNull();
    zatca.answer = null;
    expect(await detail(shop, number)).toMatchObject({ state: 'refused', code: 'BR-KSA-08', messages: [{ code: 'BR-KSA-08' }] });
    expect(await einvOverview(shop.owner)).toMatchObject({ counts: { refused: 1 }, needs: [{ number }] });
    expect(await fixInvoice(shop.owner, number, null)).toEqual({ ok: true });
    expect(await fixInvoice(shop.owner, number, null)).toEqual({ ok: false, reason: 'notNeeded' });
    expect(await work(shop)).toBeNull();
    const now = await detail(shop, number);
    expect(now.state).toBe('reported');
    expect(now.documents.map((d) => [d.counter, d.answers.map((a) => a.accepted)])).toEqual([[2, [true]], [1, [false]]]);
    expect(new Set(now.documents.map((d) => d.uuid)).size).toBe(2);
  });

  it('does not answer: the invoices wait in order, and are sent once it does', async () => {
    const shop = await newShop('انقطاع');
    const [a, b] = [await sell(shop), await sell(shop)];
    zatca.answer = () => 'drop';
    expect((await work(shop))!.again).toBeGreaterThan(0);
    expect(await detail(shop, a.number)).toMatchObject({ state: 'waiting', code: 'OFFLINE', tries: 1 });
    expect(await detail(shop, b.number)).toMatchObject({ state: 'waiting', tries: 0 });
    // The customer isn't kept waiting: a person's copy is legal once it is stamped.
    expect((await invoiceDocument(shop.reception, b.number))!.uncleared).toBe(false);
    zatca.answer = null;
    expect(await work(shop)).toBeNull();
    for (const x of [a, b]) expect((await detail(shop, x.number)).state).toBe('reported');
  });
});

describe('the records', () => {
  it('can’t be changed by the app: no document, no answer, and no counter that goes back', async () => {
    const shop = await newShop('سجل');
    await sell(shop);
    await work(shop);
    const refused = (fn: Parameters<typeof withTenant<unknown>>[1]) => expect(withTenant(shop.tenantId, fn)).rejects.toThrow();
    await refused((tx) => tx.einvDocument.updateMany({ data: { xml: '' } }));
    await refused((tx) => tx.einvDocument.deleteMany({}));
    await refused((tx) => tx.einvAnswer.updateMany({ data: { accepted: false } }));
    await refused((tx) => tx.einvInvoice.deleteMany({}));
    await refused((tx) => tx.einvUnit.deleteMany({}));
    await refused((tx) => tx.einvUnit.updateMany({ where: { environment: 'sandbox' }, data: { counter: 0, lastHash: null } }));
  });

  it('are the shop’s own, and for the owner’s eyes', async () => {
    const [a, b] = [await newShop('أ'), await newShop('ب', false)];
    const { number } = await sell(a);
    await work(a);
    expect(await switchModule(b.owner, 'einv', true)).toEqual({ ok: true });
    expect(await einvDetail(b.owner, number)).toBeNull();
    expect(await connectView(b.owner, a.branchId)).toBeNull();
    await expect(einvOverview(a.reception)).rejects.toThrow(PermissionError);
  });
});
