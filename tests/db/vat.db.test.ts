/**
 * Shops and VAT (decisions 350 and 351), through the real services as the app's database role: a
 * shop that isn't registered for VAT, whose prices and customer pages say nothing of it and whose
 * orders owe no tax invoice; and the orders of a registered shop that have none, found, issued
 * together, or left without one on the owner's word.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import type { Role } from '@/domain/roles';
import { getShopCatalog, saveDirectGarment } from '@/server/catalog';
import { getDashboard } from '@/server/dashboard';
import { hasInvoices, invoiceMonth, issueOwedInvoices, leaveWithoutInvoices, ordersWithoutInvoice } from '@/server/invoices';
import { linkToken } from '@/server/link-tokens';
import { cancelOrder, createOrder, getOrder, issueOrderInvoice, newOrderContext, type NewOrderInput } from '@/server/orders';
import { openReceipt } from '@/server/receipts';
import { updateShopProfile, type ShopProfileInput } from '@/server/shops';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { createShop, dropShops, type TestShop } from './helpers';

const ABAYA = 36_000;
const VAT_NUMBER = '300000000000003';
const ADDRESS = 'حي العليا، الرياض';
const PROFILE: ShopProfileInput = { nameAr: 'محل الاختبار', nameEn: 'Test shop', crNumber: '1010123456', vatNumber: null, noVat: false };
const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  abaya: string;
}

const made: string[] = [];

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

async function newShop(label: string): Promise<Shop> {
  const s = await createShop(label);
  made.push(s.tenantId);
  const owner = await viewerAs(s, 'owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  return { ...s, owner, reception: await viewerAs(s, 'reception'), abaya: garment.id };
}

/** An abaya for a new customer (a company when it says so), and the order as its page shows it. */
async function take(s: Shop, over: { company?: { address: string | null }; branchId?: string } = {}) {
  const name = over.company ? 'شركة الاختبار' : 'سعد الدوسري';
  const person = await withTenant(s.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name, nameKey: name, mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: s.branchId, isCompany: !!over.company, address: over.company?.address ?? null },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: over.company ? 'size' : 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: s.staffId, source: 'body', ...MM } });
    return { customerId: customer.id, profileId: profile.id };
  });
  const input: NewOrderInput = {
    ...person,
    branchId: over.branchId ?? s.branchId,
    source: { kind: 'garment', garmentTypeId: s.abaya, addOnIds: [] },
    quantity: 1,
    rush: false,
    note: null,
    promisedOn: addDays(riyadhDay(new Date()), 7),
    shownTotal: ABAYA,
    deposit: { amount: 10_000, method: 'cash' },
    fitting: null,
    delivery: null,
  };
  const result = await createOrder(s.reception, input);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  return { ...person, ...(await order(s, result.number)) };
}

async function order(s: Shop, number: number) {
  const view = await getOrder(s.owner, String(number));
  if (!view) throw new Error('order not found');
  return view;
}

const address = (s: Shop, value: string | null, branchId = s.branchId) => withTenant(s.tenantId, (tx) => tx.branch.update({ where: { id: branchId }, data: { address: value } }));

afterAll(async () => {
  await dropShops(made);
});

describe('a shop that isn’t registered for VAT (decision 350)', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await newShop('NoVat');
    // The invoice every test shop is made with: this one never issued any.
    await address(shop, ADDRESS);
    expect(await updateShopProfile(shop.owner, { ...PROFILE, noVat: true })).toEqual({ ok: true });
  });

  it('prices without VAT everywhere the counter and the customer read them', async () => {
    const o = await take(shop);
    expect((await getShopCatalog(shop.reception)).vat).toBe(false);
    expect((await newOrderContext(shop.reception, o.customerId, null))?.vat).toBe(false);
    expect(o).toMatchObject({ vat: false, invoices: [], invoiceGaps: null });
    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findFirst({ where: { orderId: o.id }, select: { id: true } }));
    if (!link) throw new Error('the order has no link');
    expect((await openReceipt(linkToken('order', link.id)))?.order).toMatchObject({ vat: false, documents: [], total: ABAYA });
    expect((await getDashboard(shop.owner)).vat).toBe(false);
  });

  it('owes no tax invoice, and can’t issue one', async () => {
    const o = await take(shop);
    expect(await issueOrderInvoice(shop.owner, o.id)).toEqual({ ok: false, reason: 'notOwed' });
    expect(await ordersWithoutInvoice(shop.owner)).toEqual({ owed: null, missing: { branches: [], customers: [] }, leftOut: null });
    expect(await issueOwedInvoices(shop.owner)).toEqual({ issued: 0 });
    expect((await getDashboard(shop.owner)).owedInvoices).toBeNull();
  });

  it('shows Finance’s invoices only if it ever issued one', async () => {
    // The test shop is made with one.
    expect(await hasInvoices(shop.owner)).toBe(true);
    const bare = randomUUID();
    made.push(bare);
    const branch = await withTenant(bare, async (tx) => {
      await tx.tenant.create({ data: { nameAr: 'محل بلا فواتير', noVat: true } });
      return tx.branch.create({ data: { nameAr: 'المعرض', kind: 'showroom' } });
    });
    const owner = await viewerAs({ ...shop, tenantId: bare, branchId: branch.id }, 'owner');
    expect(await hasInvoices(owner)).toBe(false);
    await expect(hasInvoices({ ...owner, role: 'reception' })).rejects.toBeInstanceOf(PermissionError);
  });

  it('once it registers, its orders from then on owe one, and those before don’t', async () => {
    const before = await take(shop);
    expect(await updateShopProfile(shop.owner, { ...PROFILE, vatNumber: VAT_NUMBER })).toEqual({ ok: true });
    const after = await take(shop);
    expect(after.vat).toBe(true);
    expect(after.invoices).toHaveLength(1);
    expect((await order(shop, before.number)).invoiceGaps).toBeNull();
    expect(await issueOrderInvoice(shop.owner, before.id)).toEqual({ ok: false, reason: 'notOwed' });
    // Three were taken before; it can still ask for them.
    expect(await ordersWithoutInvoice(shop.owner)).toMatchObject({ owed: null, leftOut: { count: 3, before: expect.any(Date) } });
  });
});

describe('orders without a tax invoice (decision 351)', () => {
  let shop: Shop;
  let other: Shop;
  let room: string;
  beforeAll(async () => {
    [shop, other] = [await newShop('Owed'), await newShop('Owed other')];
    room = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض بلا عنوان', kind: 'showroom' } }))).id;
  });

  it('are counted while the shop hasn’t said whether it is registered', async () => {
    const [a, b] = [await take(shop), await take(shop)];
    const cancelled = await take(shop);
    expect(await cancelOrder(shop.reception, cancelled.id, { reason: 'غيّر رأيه', refund: { amount: 10_000, method: 'cash' } })).toMatchObject({ ok: true });
    await take(other);
    const list = await ordersWithoutInvoice(shop.owner);
    expect(list.owed).toMatchObject({ vat: 'unsaid', count: 2, total: 2 * ABAYA, ready: 0 });
    expect(list.owed?.orders.map((o) => o.number)).toEqual([a.number, b.number]);
    expect(list.missing).toEqual({ branches: [], customers: [] });
    expect((await getDashboard(shop.owner)).owedInvoices).toEqual({ vat: 'unsaid', count: 2, total: 2 * ABAYA, ready: 0 });
    // Reception doesn't open Finance.
    expect((await getDashboard(shop.reception)).owedInvoices).toBeNull();
    await expect(ordersWithoutInvoice(shop.reception)).rejects.toBeInstanceOf(PermissionError);
    expect(await issueOwedInvoices(shop.owner)).toEqual({ issued: 0 });
  });

  it('name what they wait for: the showroom’s address, and a company’s', async () => {
    expect(await updateShopProfile(shop.owner, { ...PROFILE, vatNumber: VAT_NUMBER })).toEqual({ ok: true });
    await address(shop, ADDRESS);
    // Empty as an old form may have left it, not only missing.
    await address(shop, '', room);
    await take(shop, { branchId: room });
    const company = await take(shop, { company: { address: null } });
    const list = await ordersWithoutInvoice(shop.owner);
    expect(list.owed).toMatchObject({ vat: 'registered', count: 4, total: 4 * ABAYA, ready: 2 });
    expect(list.missing).toEqual({
      branches: [{ id: room, nameAr: 'معرض بلا عنوان', nameEn: null, orders: 1 }],
      customers: [{ id: company.customerId, name: 'شركة الاختبار', orders: 1 }],
    });
  });

  it('are issued together, each once, dated now; the rest wait', async () => {
    await expect(issueOwedInvoices(shop.reception)).rejects.toBeInstanceOf(PermissionError);
    const issuedBefore = (await invoiceMonth(shop.owner, null)).invoiced.count;
    // Pressed twice at the same moment: no order gets two.
    const pressed = await Promise.all([issueOwedInvoices(shop.owner), issueOwedInvoices(shop.owner)]);
    expect(pressed[0].issued + pressed[1].issued).toBe(2);
    expect((await invoiceMonth(shop.owner, null)).invoiced.count).toBe(issuedBefore + 2);
    expect((await ordersWithoutInvoice(shop.owner)).owed).toMatchObject({ count: 2, ready: 0 });
    await address(shop, ADDRESS, room);
    expect(await issueOwedInvoices(shop.owner)).toEqual({ issued: 1 });
    expect((await ordersWithoutInvoice(shop.owner)).owed).toMatchObject({ count: 1, ready: 0 });
    // Never the other shop's, which has its own order without one.
    expect((await ordersWithoutInvoice(other.owner)).owed).toMatchObject({ count: 1, vat: 'unsaid' });
  });

  it('are left without one on the owner’s word, and can be asked for again', async () => {
    await expect(leaveWithoutInvoices(shop.reception, true)).rejects.toBeInstanceOf(PermissionError);
    await leaveWithoutInvoices(shop.owner, true);
    expect(await ordersWithoutInvoice(shop.owner)).toMatchObject({ owed: null, leftOut: { count: 1 } });
    expect((await getDashboard(shop.owner)).owedInvoices).toBeNull();
    // An order taken from now on has its invoice as before.
    expect((await take(shop)).invoices).toHaveLength(1);
    await leaveWithoutInvoices(shop.owner, false);
    expect(await ordersWithoutInvoice(shop.owner)).toMatchObject({ owed: { count: 1 }, leftOut: null });
    // Nothing to ask for again: nothing is written.
    await leaveWithoutInvoices(shop.owner, false);
    const log = await withTenant(shop.tenantId, (tx) =>
      tx.auditLog.findMany({ where: { action: { in: ['invoice.left', 'invoice.asked'] } }, orderBy: { at: 'asc' }, select: { action: true, actorId: true, after: true } }),
    );
    expect(log).toEqual([
      { action: 'invoice.left', actorId: shop.owner.staffId, after: { orders: 1 } },
      { action: 'invoice.asked', actorId: shop.owner.staffId, after: { orders: 1 } },
    ]);
  });
});
