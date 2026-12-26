/**
 * The products a shop sells beside what it makes, through their real services, as the app's database role (decisions 487
 * to 508): the items and their sizes, what each branch has of them, sales at the counter with their money and their papers,
 * what comes back, what they cost and earn, and who does what. First with every other section off, then with purchasing and
 * the accounts on.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, monthAfter, monthOf, riyadhDay } from '@/domain/calendar';
import type { Account } from '@/domain/ledger';
import { ROLES, type Role } from '@/domain/roles';
import { nameKey } from '@/domain/search';
import { activityLog } from '@/server/activity';
import { saveBranch } from '@/server/branches';
import { customerDeletion, deleteCustomer, exportCustomer, getCustomer, searchCustomers } from '@/server/customers';
import { getDashboard } from '@/server/dashboard';
import { cashDrawer, closeDay } from '@/server/drawer';
import { invoiceDocument, invoiceMonth } from '@/server/invoices';
import { ordersView } from '@/server/modules/books/orders';
import { closeMonth, filesView, reopenMonth } from '@/server/modules/books/files';
import { expenseForm, recordExpense } from '@/server/modules/books/expenses';
import { monthView } from '@/server/modules/books/month';
import { billForm, billPage, saveBill, type SaveBillInput } from '@/server/modules/buy/bills';
import { receiveGoods, returnGoods, undoGoods, undoReturn, type ReturnInput } from '@/server/modules/buy/goods';
import { needList } from '@/server/modules/buy/need';
import { markSent, orderPage, saveOrder, setPrices } from '@/server/modules/buy/orders';
import { saveSupplier } from '@/server/modules/buy/suppliers';
import { linkToken } from '@/server/link-tokens';
import { sendOrderLink } from '@/server/messages';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { loadPeople } from '@/server/modules/reach/people';
import { earnedView } from '@/server/modules/retail/earned';
import { goods } from '@/server/modules/retail/goods';
import { addAtTill, addItems, itemFields, itemsView, newItemsView, saveCost, saveItem, type ItemInput, type NewItem } from '@/server/modules/retail/items';
import { itemView } from '@/server/modules/retail/one';
import { salesView } from '@/server/modules/retail/sales';
import { backView, sell, sellView, takeBack, type BackInput, type SellInput } from '@/server/modules/retail/sell';
import { countShelf, countView, moveGoods, takeInGoods, writeOff } from '@/server/modules/retail/shelf';
import { cancelOrder, changePromisedDate, customerOrders, getOrder, listOrders } from '@/server/orders';
import { PermissionError, type Viewer } from '@/server/permissions';
import { productionBoard } from '@/server/production';
import { openReceipt } from '@/server/receipts';
import { withTenant } from '@/server/tenant';
import { asOwner, createShop, dropShops, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

const NOW = new Date(), TODAY = riyadhDay(NOW), MONTH = monthOf(TODAY), LAST = monthAfter(MONTH, -1);
const send = (print = 'a') => ({ key: randomUUID(), print });

interface Shop extends TestShop {
  owner: Viewer;
  desk: Viewer;
  /** The items by what they are called in Arabic, each with its sizes by their label */
  goods: Record<string, { id: string; sizes: Record<string, string> }>;
  /** A second showroom */
  other: string;
}

type Section = 'stock' | 'buy' | 'team' | 'books' | 'reach';

/** A shop with the products on: a shemagh at 120 in three sizes, a pen at 45, cloth at 80 a metre. createShop() leaves an order of 280 with its invoice, 140 of it paid in cash. */
async function newShop(label: string, { vat = true, modules = [] as Section[] } = {}): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  await asOwner((c) => c.query('UPDATE tenants SET vat_number = $2, no_vat = $3 WHERE id = $1', [shop.tenantId, vat ? '300000000000003' : null, !vat]));
  await withTenant(shop.tenantId, (tx) => tx.branch.updateMany({ data: { address: 'طريق العليا، الرياض 12211' } }));
  const other = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض ثانٍ', kind: 'showroom', address: 'الدمام', sortOrder: 5 } }))).id;
  for (const m of ['retail' as const, ...modules]) expect(await switchModule(owner, m, true)).toEqual({ ok: true });
  expect(await addItems(owner, [ready('shemagh', '120', { sizes: '55، 58، 60' }), ready('pen', '45'), ready('cloth', '80')])).toEqual({ ok: true, added: 3 });
  const goods: Shop['goods'] = {};
  for (const i of (await itemsView(owner, { show: 'all', branchId: null })).items) goods[i.nameAr] = { id: i.id, sizes: Object.fromEntries(i.sizes.map((s) => [s.label ?? '', s.id])) };
  return { ...shop, owner, desk: await viewer('reception'), goods, other };
}

const ready = (key: string, price: string, over: Partial<NewItem> = {}): NewItem => ({ ready: key, group: '', nameAr: '', nameEn: '', unit: '', price, sizes: '', cost: '', ...over });
const own = (nameAr: string, price: string, over: Partial<NewItem> = {}): NewItem => ({ ready: null, group: 'other', nameAr, nameEn: '', unit: 'piece', price, sizes: '', cost: '', ...over });

const itemOf = (shop: Shop, name: string) => shop.goods[name]?.id ?? '';
const sizeOf = (shop: Shop, name: string, label = '') => shop.goods[name]?.sizes[label] ?? '';
const S58 = (shop: Shop) => sizeOf(shop, 'شماغ', '58');
const PEN = (shop: Shop) => sizeOf(shop, 'قلم');
const METRES = (shop: Shop) => sizeOf(shop, 'قماش بالمتر');

/** What a branch is written to have of a size; null when nobody knows. */
async function has(shop: Shop, size: string, branchId = shop.branchId): Promise<number | null> {
  const at = (await countView(shop.owner, { branchId, itemId: null })).items.flatMap((i) => i.sizes).find((s) => s.id === size);
  return at?.known ? at.has : null;
}
const count = async (shop: Shop, size: string, quantity: string, branchId = shop.branchId, viewer = shop.owner) => countShelf(viewer, branchId, [{ id: size, shown: (await countView(viewer, { branchId, itemId: null })).items.flatMap((i) => i.sizes).find((s) => s.id === size)?.has ?? 0, quantity }]);

const basket = (...lines: [size: string, quantity: number][]) => JSON.stringify(lines.map(([s, q]) => ({ s, q })));
const saleOf = (shop: Shop, lines: string, shown: number, over: Partial<SellInput> = {}): SellInput => ({ branchId: shop.branchId, basket: lines, customerId: '', order: null, method: 'cash', discount: 0, shown, ...over });
async function sold(shop: Shop, lines: string, shown: number, over: Partial<SellInput> = {}, viewer = shop.desk): Promise<number> {
  const made = await sell(viewer, saleOf(shop, lines, shown, over));
  if (!made.ok) throw new Error(JSON.stringify(made));
  expect(made.total).toBe(shown);
  return made.number;
}
const view = async (shop: Shop, number: number, viewer = shop.owner) => {
  const order = await getOrder(viewer, String(number));
  if (!order) throw new Error('no such order');
  return order;
};
const back = (over: Partial<BackInput> & Pick<BackInput, 'back' | 'shown'>, shop: Shop): BackInput => ({ branchId: shop.branchId, instead: '[]', reason: '', method: 'cash', ...over });
const linesOf = async (shop: Shop, number: number) => {
  const b = await backView(shop.desk, number);
  if (!b) throw new Error('no such sale');
  return b.lines;
};
const supplierInput = (nameAr: string) => ({ nameAr, nameEn: '', person: '', mobile: '', place: '', sells: '', vatNumber: '310000000000003', iban: '', creditDays: '30', language: 'ar', notes: '', active: true, opening: '' });
/** The number of the order that createShop() leaves. */
const thobes = async (shop: Shop) => (await withTenant(shop.tenantId, (tx) => tx.order.findUniqueOrThrow({ where: { id: shop.orderId }, select: { number: true } }))).number;
/** Somebody the shop knows, with their own place in its list of people. */
async function customer(shop: Shop, name: string, over: { company?: boolean } = {}): Promise<string> {
  return withTenant(shop.tenantId, async (tx) => {
    const c = await tx.customer.create({ data: { name, nameKey: nameKey(name), mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: shop.branchId, isCompany: !!over.company, vatNumber: over.company ? '310000000000003' : null, address: over.company ? 'الرياض' : null } });
    if (!over.company) await tx.customerProfile.create({ data: { customerId: c.id, name, relation: 'self' } });
    return c.id;
  });
}

describe('who opens the products', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R1'); });

  it('is the owner and the front desk, where the section works, and each does their own part', async () => {
    const item = itemOf(shop, 'شماغ'), size = S58(shop), number = await sold(shop, basket([size, 1]), 12_000);
    const desk: ((v: Viewer) => Promise<unknown>)[] = [
      (v) => itemsView(v, { show: 'all', branchId: null }), (v) => itemView(v, item), (v) => countView(v, { branchId: null, itemId: null }), (v) => countShelf(v, shop.branchId, [{ id: size, shown: 0, quantity: 'x' }]), (v) => takeInGoods(v, shop.branchId, []),
      (v) => moveGoods(v, item, { size: '', from: '', to: '', quantity: '' }), (v) => sellView(v, { branchId: null, order: null }), (v) => sell(v, saleOf(shop, '[]', 0)), (v) => salesView(v, { branchId: null, typed: '', before: null }), (v) => backView(v, number),
      (v) => takeBack(v, number, back({ back: {}, shown: { back: 0, due: 0 } }, shop)),
    ];
    const owner: typeof desk = [
      (v) => newItemsView(v), (v) => addItems(v, []), (v) => addAtTill(v, { nameAr: '', price: '', code: '' }), (v) => itemFields(v, item), (v) => saveItem(v, item, CHANGED), (v) => saveCost(v, item, ''), (v) => writeOff(v, item, { size: '', from: '', quantity: '', reason: '' }), (v) => earnedView(v, { month: null, branchId: null }),
    ];
    for (const [i, door] of desk.entries()) {
      for (const role of ROLES.filter((r) => r !== 'owner' && r !== 'reception')) await expect(door({ ...shop.owner, role }), `${role} ${i}`).rejects.toThrow(PermissionError);
      await expect(door(shop.desk), String(i)).resolves.toBeDefined();
    }
    for (const [i, door] of owner.entries()) for (const role of ROLES.filter((r) => r !== 'owner')) await expect(door({ ...shop.owner, role }), `${role} ${i}`).rejects.toThrow(PermissionError);
    // A discount and what came cost are the owner's, inside what the front desk does.
    await expect(sell(shop.desk, saleOf(shop, basket([size, 1]), 11_000, { discount: 1_000 }))).rejects.toThrow(PermissionError);
    await expect(takeInGoods(shop.desk, shop.branchId, [{ id: size, quantity: '1', cost: '50' }])).rejects.toThrow(PermissionError);
    expect(await itemView(shop.desk, item)).toMatchObject({ nameEn: 'Shemagh', cost: null });
    expect(await sellView(shop.desk, { branchId: null, order: null })).toMatchObject({ manages: false });
    expect(await sellView(shop.owner, { branchId: null, order: null })).toMatchObject({ manages: true });
  });

  it('is nobody while it is off, and nothing is lost', async () => {
    const item = itemOf(shop, 'شماغ'), number = await sold(shop, basket([S58(shop), 1]), 12_000);
    expect((await view(shop, number)).products).toBe(true);
    expect(await switchModule(shop.owner, 'retail', false)).toEqual({ ok: true });
    for (const door of [
      () => itemsView(shop.owner, { show: 'all', branchId: null }), () => itemView(shop.owner, item), () => itemFields(shop.owner, item), () => newItemsView(shop.owner), () => earnedView(shop.owner, { month: null, branchId: null }), () => countView(shop.owner, { branchId: null, itemId: null }),
      () => sellView(shop.owner, { branchId: null, order: null }), () => salesView(shop.owner, { branchId: null, typed: '', before: null }), () => backView(shop.owner, number), () => addItems(shop.owner, [own('شيء', '1')]), () => addAtTill(shop.owner, { nameAr: 'شيء', price: '1', code: '' }), () => saveItem(shop.owner, item, CHANGED), () => saveCost(shop.owner, item, '1'),
      () => sell(shop.owner, saleOf(shop, basket([S58(shop), 1]), 12_000)), () => takeBack(shop.owner, number, back({ back: {}, shown: { back: 0, due: 0 } }, shop)), () => count(shop, S58(shop), '1'), () => takeInGoods(shop.owner, shop.branchId, [{ id: S58(shop), quantity: '1', cost: '' }]),
      () => moveGoods(shop.owner, item, { size: S58(shop), from: shop.branchId, to: shop.other, quantity: '1' }), () => writeOff(shop.owner, item, { size: S58(shop), from: shop.branchId, quantity: '1', reason: 'own' }),
    ]) await expect(door()).rejects.toThrow(ModuleOffError);
    // The sale keeps its page and its papers; only taking it back waits for the section.
    expect(await view(shop, number)).toMatchObject({ sale: { withOrder: null }, products: false, total: 12_000, invoices: [{ type: 'invoice' }] });
    expect(await switchModule(shop.owner, 'retail', true)).toEqual({ ok: true });
    expect((await itemsView(shop.owner, { show: 'all', branchId: null })).items).toHaveLength(3);
  });

  it('never reaches another shop', async () => {
    const theirs = await newShop('R2'), size = S58(theirs), item = itemOf(theirs, 'شماغ'), number = await sold(theirs, basket([size, 1]), 12_000);
    expect(await itemView(shop.owner, item)).toBeNull();
    expect(await itemFields(shop.owner, item)).toBeNull();
    expect(await saveItem(shop.owner, item, CHANGED)).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveCost(shop.owner, item, '10')).toEqual({ ok: false, reason: 'notFound' });
    expect(await sell(shop.owner, saleOf(shop, basket([size, 1]), 12_000))).toEqual({ ok: false, reason: 'gone' });
    expect(await takeInGoods(shop.owner, shop.branchId, [{ id: size, quantity: '1', cost: '' }])).toEqual({ ok: false, reason: 'gone' });
    expect(await takeInGoods(shop.owner, theirs.branchId, [{ id: S58(shop), quantity: '1', cost: '' }])).toEqual({ ok: false, reason: 'branch' });
    expect(await countShelf(shop.owner, shop.branchId, [{ id: size, shown: 0, quantity: '4' }])).toEqual({ ok: false, reason: 'gone' });
    expect(await sell(shop.owner, saleOf(shop, basket([S58(shop), 1]), 12_000, { customerId: await customer(theirs, 'غيرهم') }))).toEqual({ ok: false, reason: 'customer' });
    // Both shops count from 1050: the number is their own.
    const mine = await salesView(shop.owner, { branchId: null, typed: String(number), before: null });
    expect(mine.rows.every((r) => r.number === number)).toBe(true);
    expect(await withTenant(shop.tenantId, (tx) => tx.retailItem.count({ where: { id: item } }))).toBe(0);
  });
});

const CHANGED: ItemInput = { nameAr: 'شماغ', nameEn: 'Shemagh', group: 'head', price: '120', min: '', active: true, sizes: [] };

describe('the items', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R3'); });

  it('come from the ready list with their sizes, or are the shop’s own, with its name and its price', async () => {
    const key = send();
    const typed = [ready('igal', '65', { sizes: '52 53', cost: '30' }), own('حزام جلد', '٩٥٫٥', { nameEn: 'Leather belt', sizes: 'أسود، بني' }), own('خياطة زر', '5', { unit: 'metre' })];
    expect(await addItems(shop.owner, typed, key)).toEqual({ ok: true, added: 3 });
    // Pressed again when the connection dropped: once. Changed before it was pressed again, it says what was saved.
    expect(await addItems(shop.owner, typed, key)).toEqual({ ok: true, added: 3 });
    expect(await addItems(shop.owner, typed.slice(1), { ...key, print: 'b' })).toEqual({ ok: false, reason: 'savedBefore', saved: { ok: true, added: 3 } });
    const { items, counts } = await itemsView(shop.owner, { show: 'all', branchId: null });
    expect(items.map((i) => [i.group, i.nameAr, i.price, i.unit, i.sizes.map((s) => s.label)])).toEqual([
      ['head', 'شماغ', 12_000, 'piece', ['55', '58', '60']], ['head', 'عقال', 6_500, 'piece', ['52', '53']], ['access', 'قلم', 4_500, 'piece', [null]], ['cloth', 'قماش بالمتر', 8_000, 'metre', [null]],
      ['other', 'حزام جلد', 9_550, 'piece', ['أسود', 'بني']], ['other', 'خياطة زر', 500, 'metre', [null]],
    ]);
    // createShop() leaves one that is put aside.
    expect(counts).toEqual({ all: 6, low: 0, under: 0, unknown: 6, gone: 1 });
    const page = await newItemsView(shop.owner);
    expect([...page.have.keys()].sort()).toEqual(['cloth', 'igal', 'pen', 'shemagh']);
    expect(page.vat).toBe(true);
    expect((await activityLog(shop.owner, 'all', null)).entries.filter((e) => e.action === 'retail.items_added')).toHaveLength(2);
  });

  it('say what is wrong, each by its place, and none is added', async () => {
    const before = (await itemsView(shop.owner, { show: 'all', branchId: null })).items.length;
    expect(await addItems(shop.owner, [ready('ring', ''), own('', '0'), own('م'.repeat(61), '1', { sizes: '1، 1' }), own('جيد', '10', { cost: 'x' }), ready('nothing', '1')])).toEqual({
      ok: false, reason: 'invalid', problems: { 0: { price: 'required' }, 1: { nameAr: 'required', price: 'invalid' }, 2: { nameAr: 'tooLong', sizes: 'twice' }, 3: { cost: 'invalid' }, 4: { nameAr: 'required' } },
    });
    expect(await addItems(shop.owner, [])).toEqual({ ok: false, reason: 'empty' });
    expect(await addItems(shop.owner, Array.from({ length: 81 }, () => own('س', '1')))).toEqual({ ok: false, reason: 'tooMany' });
    expect((await itemsView(shop.owner, { show: 'all', branchId: null })).items).toHaveLength(before);
  });

  it('are named and priced at the counter when what is sold isn’t in the list, with the barcode it was scanned by', async () => {
    const key = send(), typed = { nameAr: ' محفظة  جلد ', price: '٧٥', code: '777 0001' };
    const added = await addAtTill(shop.owner, typed, key);
    if (!added.ok) throw new Error(added.reason);
    // Pressed again when the connection dropped: once.
    expect(await addAtTill(shop.owner, typed, key)).toEqual(added);
    const { goods, manages } = (await sellView(shop.owner, { branchId: shop.branchId, order: null }))!;
    expect(manages).toBe(true);
    expect(goods.filter((g) => g.group === 'other' && g.nameAr === 'محفظة جلد')).toEqual([expect.objectContaining({ price: 7_500, unit: 'piece', nameEn: null, sizes: [{ id: added.size, label: null, code: '7770001', has: 0, known: false }] })]);
    expect((await sellView(shop.desk, { branchId: shop.branchId, order: null }))!.manages).toBe(false);
    // It is sold at once, though nobody counted it.
    expect(await sell(shop.owner, { branchId: shop.branchId, basket: JSON.stringify([{ s: added.size, q: 1 }]), customerId: '', order: null, method: 'cash', discount: 0, shown: 7_500 })).toMatchObject({ ok: true });
    expect(await addAtTill(shop.owner, { nameAr: '', price: '', code: '1'.repeat(41) })).toEqual({ ok: false, reason: 'invalid', problems: { nameAr: 'required', price: 'required', code: 'tooLong' } });
    expect(await addAtTill(shop.owner, { nameAr: 'محفظة أخرى', price: '0', code: '' })).toEqual({ ok: false, reason: 'invalid', problems: { price: 'invalid' } });
    // Its barcode is that one's from then on.
    expect(await addAtTill(shop.owner, { nameAr: 'محفظة أخرى', price: '80', code: '7770001' })).toEqual({ ok: false, reason: 'invalid', problems: { code: 'taken' }, other: { nameAr: 'محفظة جلد', nameEn: null, active: true } });
    // Still when it isn't sold any more, which is said: it is in no list to be looked for in.
    await withTenant(shop.tenantId, (tx) => tx.retailItem.updateMany({ where: { nameAr: 'محفظة جلد' }, data: { active: false } }));
    expect(await addAtTill(shop.owner, { nameAr: 'محفظة أخرى', price: '80', code: '7770001' })).toMatchObject({ problems: { code: 'taken' }, other: { active: false } });
  });

  it('change, with their barcodes, and are put aside but never deleted', async () => {
    const id = itemOf(shop, 'شماغ'), fields = await itemFields(shop.owner, id);
    if (!fields) throw new Error('no item');
    const sizes = fields.sizes.map(({ has: _, ...s }) => s);
    const [a, b, c] = sizes;
    if (!a || !b || !c) throw new Error('no sizes');
    // A barcode is one size's, in the whole shop; a label too, in its item.
    expect(await saveItem(shop.owner, id, { ...fields, sizes: [{ ...a, code: '628 1' }, { ...b, code: '6281' }, { ...c, label: '55' }] })).toEqual({ ok: false, reason: 'invalid', problems: {}, sizes: { 1: { code: 'twice' }, 2: { label: 'twice' } } });
    expect(await saveItem(shop.owner, id, { ...fields, nameAr: ' شماغ  أحمر ', price: '125', min: '4', sizes: [{ ...a, code: 'a1' }, { ...b, code: '٦٢٨١' }, { ...c, active: false }, { id: null, label: '62', code: '', active: true }, { id: null, label: '', code: '', active: true }] })).toEqual({ ok: true });
    expect(await itemFields(shop.owner, id)).toMatchObject({ nameAr: 'شماغ أحمر', price: '125', min: '4', sizes: [{ label: '55', code: 'A1' }, { label: '58', code: '6281' }, { label: '60', active: false }, { label: '62', code: '' }] });
    const pen = itemOf(shop, 'قلم'), penFields = await itemFields(shop.owner, pen);
    if (!penFields?.sizes[0]) throw new Error('no pen');
    expect(await saveItem(shop.owner, pen, { ...penFields, sizes: [{ ...penFields.sizes[0], code: 'A1' }] })).toEqual({ ok: false, reason: 'invalid', problems: {}, sizes: { 0: { code: 'taken', other: { nameAr: 'شماغ أحمر', nameEn: 'Shemagh', active: true } } } });
    // The two barcodes change places in one go.
    const now = await itemFields(shop.owner, id);
    expect(await saveItem(shop.owner, id, { ...now!, sizes: now!.sizes.map((s) => ({ ...s, code: s.code === 'A1' ? '6281' : s.code === '6281' ? 'A1' : s.code })) })).toEqual({ ok: true });
    expect((await itemFields(shop.owner, id))?.sizes.map((s) => s.code)).toEqual(['6281', 'A1', '', '']);
    // A page that doesn't know a size somebody else added meanwhile changes nothing.
    expect(await saveItem(shop.owner, id, { ...fields, sizes })).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveItem(shop.owner, id, { ...now!, sizes: now!.sizes.map((s) => ({ ...s, active: false })) })).toMatchObject({ problems: { sizes: 'required' } });
    expect(await saveItem(shop.owner, pen, { ...penFields, active: false })).toEqual({ ok: true });
    expect((await itemsView(shop.owner, { show: 'gone', branchId: null })).items.map((i) => i.nameAr)).toContain('قلم');
    expect(await sell(shop.owner, saleOf(shop, basket([PEN(shop), 1]), 4_500))).toEqual({ ok: false, reason: 'gone' });
    expect(await saveItem(shop.owner, pen, { ...penFields, active: true })).toEqual({ ok: true });
    await expect(withTenant(shop.tenantId, (tx) => tx.retailItem.delete({ where: { id: pen } }))).rejects.toThrow();
  });
});

describe('what a branch has', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R4'); });

  it('is unknown until somebody counts, and a first count is no gain', async () => {
    const size = S58(shop);
    expect(await has(shop, size)).toBeNull();
    await sold(shop, basket([size, 2]), 24_000);
    // Two were sold, and nobody knows what there was: the page warns of nothing.
    expect((await itemsView(shop.owner, { show: 'all', branchId: null })).items[0]).toMatchObject({ state: 'unknown', low: false });
    expect(await count(shop, size, '10', shop.branchId, shop.desk)).toEqual({ ok: true, counted: 1, differed: 0 });
    expect(await has(shop, size)).toBe(10);
    expect(await count(shop, size, '9')).toEqual({ ok: true, counted: 1, differed: 1 });
    expect((await itemView(shop.owner, itemOf(shop, 'شماغ')))?.moves.map((m) => [m.kind, m.quantity])).toEqual([['count', -1], ['start', 12], ['sold', -2]]);
    // What the page left empty isn't touched, and a number that isn't one is said by its size.
    expect(await countShelf(shop.owner, shop.branchId, [{ id: size, shown: 9, quantity: ' ' }])).toEqual({ ok: false, reason: 'empty' });
    expect(await countShelf(shop.owner, shop.branchId, [{ id: size, shown: 9, quantity: '٨' }, { id: PEN(shop), shown: 0, quantity: '1.5' }])).toEqual({ ok: false, reason: 'invalid', problems: { [PEN(shop)]: { kind: 'invalid' } } });
    expect(await has(shop, size)).toBe(9);
  });

  it('is asked again when something was sold while somebody counted', async () => {
    const size = S58(shop);
    await sold(shop, basket([size, 1]), 12_000);
    expect(await countShelf(shop.owner, shop.branchId, [{ id: size, shown: 9, quantity: '9' }])).toEqual({ ok: false, reason: 'invalid', problems: { [size]: { kind: 'changed', has: 8 } } });
    expect(await countShelf(shop.owner, shop.branchId, [{ id: size, shown: 8, quantity: '8' }])).toEqual({ ok: true, counted: 1, differed: 0 });
  });

  it('grows by what came, goes to the other showroom, and is written off with its reason', async () => {
    const size = S58(shop), item = itemOf(shop, 'شماغ'), key = send();
    const came = [{ id: size, quantity: '5', cost: '60' }, { id: METRES(shop), quantity: '٢٥٫٥', cost: '' }];
    expect(await takeInGoods(shop.owner, shop.branchId, came, key)).toEqual({ ok: true, sizes: 2 });
    expect(await takeInGoods(shop.owner, shop.branchId, came, key)).toEqual({ ok: true, sizes: 2 });
    expect([await has(shop, size), await has(shop, METRES(shop))]).toEqual([13, 2_550]);
    expect(await moveGoods(shop.desk, item, { size, from: shop.branchId, to: shop.other, quantity: '4' })).toEqual({ ok: true });
    expect([await has(shop, size), await has(shop, size, shop.other)]).toEqual([9, 4]);
    expect(await moveGoods(shop.desk, item, { size, from: shop.branchId, to: shop.branchId, quantity: '0' })).toEqual({ ok: false, reason: 'invalid', problems: { to: 'same', quantity: 'invalid' } });
    expect(await writeOff(shop.owner, item, { size, from: shop.other, quantity: '1', reason: 'damaged' })).toEqual({ ok: true });
    expect(await writeOff(shop.owner, item, { size, from: '', quantity: '', reason: '' })).toEqual({ ok: false, reason: 'invalid', problems: { from: 'required', quantity: 'required', reason: 'required' } });
    expect(await has(shop, size, shop.other)).toBe(3);
    const page = await itemView(shop.desk, item);
    expect(page?.sizes.find((s) => s.id === size)).toMatchObject({ has: 12, known: true, state: 'enough' });
    expect(page?.moves.slice(0, 3).map((m) => [m.kind, m.quantity, m.branch.nameAr, m.other?.nameAr ?? null, m.reason])).toEqual(expect.arrayContaining([['off', -1, 'معرض ثانٍ', null, 'damaged']]));
    expect(page?.moves.filter((m) => m.kind === 'moved').map((m) => m.other?.nameAr).sort()).toHaveLength(2);
    expect(await takeInGoods(shop.owner, shop.branchId, [{ id: size, quantity: ' ', cost: '' }])).toEqual({ ok: false, reason: 'empty' });
    expect(await takeInGoods(shop.owner, shop.branchId, [{ id: size, quantity: '1.5', cost: '' }, { id: METRES(shop), quantity: '3', cost: 'x' }])).toEqual({ ok: false, reason: 'invalid', problems: { [size]: { quantity: true }, [METRES(shop)]: { cost: true } } });
  });

  it('is asked for on the dashboard when it runs low, or when more was sold than there was', async () => {
    const alerts = () => withTenant(shop.tenantId, (tx) => moduleAlerts(tx)), item = itemOf(shop, 'شماغ'), size = S58(shop);
    expect(await alerts()).toEqual([]);
    const fields = await itemFields(shop.owner, item);
    expect(await saveItem(shop.owner, item, { ...fields!, min: '9' })).toEqual({ ok: true });
    // The other showroom has 3 of the 9 it wants; sizes nobody counted say nothing.
    expect(await alerts()).toEqual([{ key: 'retailLow', count: 1, href: '/products?show=low' }]);
    expect((await itemsView(shop.owner, { show: 'low', branchId: shop.other })).items[0]?.sizes.find((s) => s.id === size)).toMatchObject({ has: 3, state: 'low', low: true });
    await sold(shop, basket([size, 5]), 60_000, { branchId: shop.other });
    expect(await alerts()).toEqual([{ key: 'retailUnder', count: 1, href: '/products?show=under' }, { key: 'retailLow', count: 1, href: '/products?show=low' }]);
    expect(await has(shop, size, shop.other)).toBe(-2);
    // Counting says what is there. It is this showroom's first count: what the book was short of was there all along.
    expect(await count(shop, size, '0', shop.other)).toEqual({ ok: true, counted: 1, differed: 0 });
    expect(await alerts()).toEqual([{ key: 'retailLow', count: 1, href: '/products?show=low' }]);
    expect(await saveItem(shop.owner, item, { ...fields!, min: '' })).toEqual({ ok: true });
  });

  it('is the sum of what moved, and nobody writes it by hand', async () => {
    const rows = await withTenant(shop.tenantId, (tx) => tx.$queryRaw<{ wrong: number }[]>`
      SELECT count(*)::int AS wrong FROM retail_shelf s WHERE s."left" <> COALESCE((SELECT sum(m.quantity) FROM retail_moves m WHERE m.tenant_id = s.tenant_id AND m.size_id = s.size_id AND m.branch_id = s.branch_id), 0)`);
    expect(rows).toEqual([{ wrong: 0 }]);
    await expect(withTenant(shop.tenantId, (tx) => tx.$executeRaw`UPDATE retail_shelf SET "left" = 99 WHERE size_id = ${S58(shop)}::uuid`)).rejects.toThrow();
    await expect(withTenant(shop.tenantId, (tx) => tx.$executeRaw`DELETE FROM retail_moves WHERE size_id = ${S58(shop)}::uuid`)).rejects.toThrow();
  });
});

describe('a sale at the counter', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R5'); await count(shop, S58(shop), '10'); });

  it('is an order handed over at once: its number, its money and its tax invoice', async () => {
    const key = send(), input = saleOf(shop, basket([S58(shop), 2], [METRES(shop), 350]), 52_000, { method: 'mada' });
    const made = await sell(shop.desk, input, key);
    expect(made).toMatchObject({ ok: true, total: 52_000 });
    expect(await sell(shop.desk, input, key)).toEqual(made);
    if (!made.ok) return;
    const order = await view(shop, made.number, shop.desk);
    expect(order).toMatchObject({
      sale: { withOrder: null, insteadOf: null, soldAgain: null }, state: 'delivered', total: 52_000, paid: 52_000, balance: 0, customer: { walkIn: true, deleted: false },
      items: [{ garment: { nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)' }, quantity: 2, unitPrice: 12_000 }, { garment: { nameAr: 'قماش بالمتر (3.5 م)', nameEn: 'Cloth by the metre (3.5 m)' }, quantity: 1, unitPrice: 28_000 }],
      payments: [{ kind: 'payment', method: 'mada', amount: 52_000 }], invoices: [{ type: 'invoice', kind: 'simplified', total: 52_000 }],
    });
    // It can't be changed as an order of thobes is: neither cancelled, nor made again, nor given another day.
    expect(order).toMatchObject({ cancellable: false, reworkable: false, fitting: null, products: true });
    expect(await cancelOrder(shop.owner, order.id, { reason: 'غلط', refund: { amount: 52_000, method: 'mada' } })).toEqual({ ok: false, reason: 'started' });
    expect(await changePromisedDate(shop.owner, order.id, addDays(TODAY, 3))).toMatchObject({ ok: false });
    expect([await has(shop, S58(shop)), await has(shop, METRES(shop))]).toEqual([8, null]);
    const invoice = await invoiceDocument(shop.owner, order.invoices[0]!.number);
    expect(invoice).toMatchObject({ kind: 'simplified', lines: [{ nameAr: 'شماغ (58)', quantity: 2, total: 24_000 }, { nameAr: 'قماش بالمتر (3.5 م)', quantity: 1, total: 28_000 }] });
    expect(order.events.map((e) => e.detail.kind)).toEqual(expect.arrayContaining(['created', 'paid']));
  });

  it('is in the drawer and the invoices of the day, and in none of what is about making', async () => {
    const number = await sold(shop, basket([PEN(shop), 1]), 4_500);
    const drawer = await cashDrawer(shop.owner, shop.branchId);
    expect(drawer.payments.at(-1)).toMatchObject({ orderNumber: number, walkIn: true, amount: 4_500, method: 'cash' });
    expect((await invoiceMonth(shop.owner, null)).rows[0]).toMatchObject({ walkIn: true, total: 4_500 });
    // Found by its number, and in no list.
    for (const filter of ['open', 'delivered', 'all'] as const) expect((await listOrders(shop.owner, { filter, sort: 'newest', q: '', branchId: null })).items.some((o) => o.counter)).toBe(false);
    expect((await listOrders(shop.owner, { filter: 'all', sort: 'newest', q: String(number), branchId: null })).items).toMatchObject([{ number, counter: true, walkIn: true }]);
    const board = await productionBoard({ kind: 'staff', tenantId: shop.tenantId, staffId: shop.owner.staffId, role: 'owner', nameAr: '', nameEn: null } as never);
    expect(JSON.stringify(board)).not.toContain(`"${number}"`);
    expect((await getDashboard(shop.owner)).ready.some((o) => o.counter)).toBe(false);
    // Nor in what the shop knows of its customers: the cash customer is nobody.
    expect((await searchCustomers(shop.owner, '')).items.map((c) => c.name)).not.toContain('عميل نقدي');
    expect((await searchCustomers(shop.owner, 'نقدي')).items).toEqual([]);
    expect(await withTenant(shop.tenantId, (tx) => tx.customer.count({ where: { walkIn: true } }))).toBe(1);
    // The day closes with the sale's cash in it: the other showroom's, which has no close yet.
    await sold(shop, basket([PEN(shop), 2]), 9_000, { branchId: shop.other });
    expect(await closeDay(shop.owner, shop.other, { opening: 0, counted: 9_000, kept: 0, reason: null, cash: 9_000 })).toEqual({ ok: true, difference: 0 });
  });

  it('is refused when a price changed since the page showed it, and says what it comes to now', async () => {
    const pen = itemOf(shop, 'قلم'), fields = await itemFields(shop.owner, pen);
    expect(await saveItem(shop.owner, pen, { ...fields!, price: '50' })).toEqual({ ok: true });
    expect(await sell(shop.desk, saleOf(shop, basket([PEN(shop), 2]), 9_000))).toEqual({ ok: false, reason: 'price', total: 10_000 });
    expect(await saveItem(shop.owner, pen, { ...fields!, price: '45' })).toEqual({ ok: true });
  });

  it('says what is wrong, and moves nothing', async () => {
    const size = S58(shop), before = await has(shop, size), orders = () => withTenant(shop.tenantId, (tx) => tx.order.count()), count0 = await orders();
    for (const [over, reason] of [
      [{ basket: 'x' }, 'invalid'], [{ basket: '[]' }, 'empty'], [{ branchId: randomUUID() }, 'branch'], [{ method: 'later' }, 'method'], [{ basket: basket([randomUUID(), 1]) }, 'gone'], [{ basket: basket([size, 501]) }, 'invalid'], [{ customerId: 'x' }, 'customer'], [{ customerId: randomUUID() }, 'customer'], [{ order: 1 }, 'order'],
    ] as [Partial<SellInput>, string][]) expect([over, (await sell(shop.owner, saleOf(shop, basket([size, 1]), 12_000, over)) as { reason?: string }).reason]).toEqual([over, reason]);
    // A basket of more than one sale takes is said to be that, not a mistake in it.
    expect(await sell(shop.owner, saleOf(shop, JSON.stringify(Array.from({ length: 41 }, () => ({ s: randomUUID(), q: 1 }))), 12_000))).toEqual({ ok: false, reason: 'tooMuch' });
    for (const discount of [12_000, 99_999, -5]) expect(await sell(shop.owner, saleOf(shop, basket([size, 1]), 12_000 - discount, { discount }))).toEqual({ ok: false, reason: 'discount' });
    expect([await has(shop, size), await orders()]).toEqual([before, count0]);
  });

  it('has the owner’s discount shared over its lines, by name', async () => {
    const number = await sold(shop, basket([S58(shop), 1], [PEN(shop), 1]), 15_000, { discount: 1_500 }, shop.owner), order = await view(shop, number);
    expect(order.items.map((i) => [i.unitPrice, i.discount, i.total])).toEqual([[12_000, { nameAr: 'خصم', nameEn: 'Discount', amount: 1_091 }, 10_909], [4_500, { nameAr: 'خصم', nameEn: 'Discount', amount: 409 }, 4_091]]);
    expect(order.invoices).toMatchObject([{ total: 15_000 }]);
  });

  it('goes with a thobe’s order, each with its own number, and each says the other', async () => {
    const first = await thobes(shop), thobe = await view(shop, first);
    expect(await sellView(shop.desk, { branchId: null, order: first })).toMatchObject({ order: { number: first, customer: thobe.customer.name }, branchId: shop.branchId });
    const number = await sold(shop, basket([PEN(shop), 1]), 4_500, { order: first }), sale = await view(shop, number);
    expect(sale).toMatchObject({ sale: { withOrder: first }, customer: { id: thobe.customer.id, walkIn: false } });
    expect(await view(shop, first)).toMatchObject({ total: thobe.total, sale: null, soldWith: [{ number, total: 4_500, items: [{ nameAr: 'قلم', quantity: 1 }] }] });
    // Not with another sale, nor with an order that isn't there.
    expect(await sellView(shop.desk, { branchId: null, order: number })).toBeNull();
    expect(await sellView(shop.desk, { branchId: null, order: 987_654 })).toBeNull();
    // One that was cancelled while the page was open: it says so, and nothing is sold.
    const at = await has(shop, PEN(shop));
    await withTenant(shop.tenantId, (tx) => tx.order.updateMany({ where: { number: first }, data: { cancelledAt: NOW, cancelReason: 'تجربة' } }));
    expect(await sell(shop.desk, saleOf(shop, basket([PEN(shop), 1]), 4_500, { order: first }))).toEqual({ ok: false, reason: 'order' });
    await withTenant(shop.tenantId, (tx) => tx.order.updateMany({ where: { number: first }, data: { cancelledAt: null, cancelReason: null } }));
    expect(await has(shop, PEN(shop))).toBe(at);
  });

  it('is a customer’s when one is chosen: on their page, in the copy of their data, and it stays when they are deleted', async () => {
    const id = await customer(shop, 'فهد السبيعي'), number = await sold(shop, basket([PEN(shop), 3]), 13_500, { customerId: id });
    expect((await customerOrders(shop.owner, id)).items).toMatchObject([{ number, counter: true, balance: 0 }]);
    const copy = await exportCustomer(shop.owner, id);
    expect(copy?.orders).toMatchObject([{ total: 13_500, items: [{ quantity: 3 }] }]);
    expect(await customerDeletion(shop.owner, id)).toEqual({ orders: 1, open: 0, owed: 0 });
    expect(await deleteCustomer(shop.owner, id)).toMatchObject({ ok: true });
    expect(await getCustomer(shop.owner, id)).toBeNull();
    expect(await view(shop, number)).toMatchObject({ customer: { deleted: true, walkIn: false }, total: 13_500, invoices: [{ total: 13_500 }] });
    expect((await salesView(shop.owner, { branchId: null, typed: String(number), before: null })).rows).toMatchObject([{ number, customer: null, walkIn: false }]);
    // Theirs no more: it can still come back.
    const [line] = await linesOf(shop, number);
    expect(await takeBack(shop.desk, number, back({ back: { [line!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 4_500, due: 0 } }, shop))).toMatchObject({ ok: true, back: 4_500 });
  });

  it('has a link for the customer that shows a purchase, when somebody sends it: nothing of it is made or waits to be collected', async () => {
    const id = await customer(shop, 'تركي'), number = await sold(shop, basket([PEN(shop), 1]), 4_500, { customerId: id }), order = await view(shop, number);
    // Selling sends nobody a message by itself.
    expect(order).toMatchObject({ messages: [], receiptLink: null });
    expect(await sendOrderLink(shop.desk, order.id)).toMatchObject({ ok: true, kind: 'delivered' });
    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findFirstOrThrow({ where: { orderId: order.id }, select: { id: true } }));
    expect(await openReceipt(linkToken('order', link.id))).toMatchObject({ order: { number, sale: true, total: 4_500, balance: 0, pickupCode: null, documents: [{ type: 'invoice' }] } });
    // The cash customer has no number to send it to.
    expect(await sendOrderLink(shop.desk, (await view(shop, await sold(shop, basket([PEN(shop), 1]), 4_500))).id)).toEqual({ ok: false, reason: 'noMobile' });
  });

  it('has a tax invoice in a company’s name', async () => {
    const id = await customer(shop, 'شركة الضيافة', { company: true }), number = await sold(shop, basket([S58(shop), 1]), 12_000, { customerId: id, method: 'bank_transfer' }), order = await view(shop, number);
    // As any order of a company's: until its address is whole, the page says what the invoice needs.
    expect(order.invoices.length ? order.invoices : order.invoiceGaps).toEqual(order.invoices.length ? expect.arrayContaining([expect.objectContaining({ kind: 'standard' })]) : expect.arrayContaining(['buyerAddress']));
    expect(order.customer).toMatchObject({ name: 'شركة الضيافة', walkIn: false });
  });

  it('is on the page of the sales, the latest first, and is found by its number or by whom it was sold to', async () => {
    const all = await salesView(shop.desk, { branchId: null, typed: '', before: null });
    expect(all.rows.map((r) => r.number)).toEqual([...all.rows.map((r) => r.number)].sort((a, b) => b - a));
    // What was exchanged was one sale; what it comes to is what stands.
    expect(all.sold).toEqual({ count: all.rows.filter((r) => r.insteadOf === null).length, back: all.rows.filter((r) => r.back).length, total: all.rows.filter((r) => !r.back).reduce((s, r) => s + r.total, 0) });
    expect((await salesView(shop.desk, { branchId: null, typed: 'الضيافة', before: null })).rows).toMatchObject([{ customer: 'شركة الضيافة', methods: ['bank_transfer'], lines: [{ nameAr: 'شماغ (58)', quantity: 1 }] }]);
    expect((await salesView(shop.desk, { branchId: shop.other, typed: '', before: null })).rows).toMatchObject([{ total: 9_000, branch: { nameAr: 'معرض ثانٍ' } }]);
    const second = all.rows[1]!.number;
    expect((await salesView(shop.desk, { branchId: null, typed: '', before: second })).rows[0]?.number).toBeLessThan(second);
  });

  it('has a receipt and no tax invoice in a shop that isn’t registered for VAT', async () => {
    const small = await newShop('R6', { vat: false }), number = await sold(small, basket([S58(small), 1]), 12_000);
    expect(await view(small, number)).toMatchObject({ invoices: [], invoiceGaps: null, vat: false, total: 12_000 });
    expect(await sellView(small.desk, { branchId: null, order: null })).toMatchObject({ vat: false });
  });

  it('is made once when two people sell at once, and each has its own number', async () => {
    const before = await has(shop, S58(shop));
    const made = await Promise.all(Array.from({ length: 4 }, () => sold(shop, basket([S58(shop), 1], [PEN(shop), 1]), 16_500)));
    expect(new Set(made).size).toBe(4);
    expect(await has(shop, S58(shop))).toBe((before ?? 0) - 4);
  });
});

describe('what comes back', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R7'); for (const s of [S58(shop), PEN(shop)]) await count(shop, s, '20'); });

  it('is taken off a sale, which is written again with what stays: the money, the papers and the shelf follow', async () => {
    const number = await sold(shop, basket([S58(shop), 3], [PEN(shop), 1]), 40_500, { method: 'mada' }), [shemagh] = await linesOf(shop, number), key = send();
    const input = back({ back: { [shemagh!.id]: { quantity: 1, damaged: 0 } }, reason: ' المقاس  صغير ', method: 'mada', shown: { back: 12_000, due: 0 } }, shop);
    const done = await takeBack(shop.desk, number, input, key);
    expect(done).toMatchObject({ ok: true, number, back: 12_000, due: 0 });
    expect(await takeBack(shop.desk, number, input, key)).toEqual(done);
    if (!done.ok || done.sale === null) throw new Error('nothing was sold again');
    const [first, second] = [await view(shop, number), await view(shop, done.sale)];
    expect(first).toMatchObject({ state: 'cancelled', cancelReason: 'المقاس صغير', sale: { soldAgain: done.sale }, paid: 0, invoices: expect.arrayContaining([expect.objectContaining({ type: 'credit_note', total: 40_500, reason: 'المقاس صغير' })]) as unknown as [] });
    expect(second).toMatchObject({ sale: { insteadOf: number }, total: 28_500, paid: 28_500, payments: [{ method: 'mada', amount: 28_500 }], items: [{ quantity: 2, unitPrice: 12_000 }, { quantity: 1, unitPrice: 4_500 }], invoices: [{ type: 'invoice', total: 28_500 }] });
    expect([await has(shop, S58(shop)), await has(shop, PEN(shop))]).toEqual([18, 19]);
    // Once: what is back can't come back again; what was sold in its place can.
    expect(await takeBack(shop.desk, number, input)).toEqual({ ok: false, reason: 'notFound' });
    expect(await backView(shop.desk, number)).toBeNull();
    expect((await linesOf(shop, done.sale)).map((l) => l.quantity)).toEqual([2, 1]);
    expect((await salesView(shop.desk, { branchId: null, typed: '', before: null })).rows.slice(0, 2)).toMatchObject([{ number: done.sale, insteadOf: number, back: false }, { number, again: done.sale, back: true }]);
  });

  it('whole, leaves no other sale; what is damaged doesn’t go on the shelf again', async () => {
    const number = await sold(shop, basket([S58(shop), 2]), 24_000), [line] = await linesOf(shop, number), before = await has(shop, S58(shop));
    expect(await takeBack(shop.desk, number, back({ back: { [line!.id]: { quantity: 2, damaged: 1 } }, shown: { back: 24_000, due: 0 } }, shop))).toEqual({ ok: true, number, sale: null, back: 24_000, due: 0 });
    expect(await has(shop, S58(shop))).toBe((before ?? 0) + 1);
    // Nobody typed why: the credit note says it was a return.
    expect((await view(shop, number)).invoices.find((i) => i.type === 'credit_note')).toMatchObject({ reason: 'إرجاع من العميل' });
    expect((await itemView(shop.owner, itemOf(shop, 'شماغ')))?.moves.slice(0, 2).map((m) => m.kind).sort()).toEqual(['back', 'off']);
  });

  it('is changed for something else: only the difference is paid, or given back', async () => {
    const number = await sold(shop, basket([S58(shop), 1]), 12_000), [line] = await linesOf(shop, number), whole = { [line!.id]: { quantity: 1, damaged: 0 } };
    // Three pens for a shemagh: 15 more. The page's figure has to be the server's.
    expect(await takeBack(shop.desk, number, back({ back: whole, instead: basket([PEN(shop), 3]), shown: { back: 0, due: 1_000 } }, shop))).toEqual({ ok: false, reason: 'price', back: 0, due: 1_500 });
    expect(await takeBack(shop.desk, number, back({ back: whole, instead: basket([PEN(shop), 3]), method: '', shown: { back: 0, due: 1_500 } }, shop))).toEqual({ ok: false, reason: 'method' });
    const done = await takeBack(shop.desk, number, back({ back: whole, instead: basket([PEN(shop), 3]), method: 'mada', shown: { back: 0, due: 1_500 } }, shop));
    expect(done).toMatchObject({ ok: true, due: 1_500 });
    if (!done.ok || done.sale === null) throw new Error('nothing was sold');
    expect((await view(shop, done.sale)).payments.map((p) => [p.method, p.amount]).sort()).toEqual([['cash', 12_000], ['mada', 1_500]]);
    // Back for one pen: the rest of the two ways it was paid.
    const [pens] = await linesOf(shop, done.sale);
    const again = await takeBack(shop.desk, done.sale, back({ back: { [pens!.id]: { quantity: 2, damaged: 0 } }, shown: { back: 9_000, due: 0 } }, shop));
    expect(again).toMatchObject({ ok: true, back: 9_000 });
    if (!again.ok || again.sale === null) throw new Error('nothing stays');
    expect(await view(shop, again.sale)).toMatchObject({ total: 4_500, payments: [{ method: 'cash', amount: 4_500 }], sale: { insteadOf: done.sale } });
  });

  it('of an older sale makes no sale of today: what was taken today is less what was given back', async () => {
    const mine = await newShop('R14'), number = await sold(mine, basket([S58(mine), 2]), 24_000), today = async (branchId: string | null = null) => (await salesView(mine.desk, { branchId, typed: '', before: null })).sold;
    await asOwner(async (c) => {
      const day = new Date(NOW.getTime() - 10 * 86_400_000);
      for (const table of ['payments', 'retail_moves']) await c.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
      await c.query('UPDATE orders SET created_at = $2, delivered_at = $2 WHERE tenant_id = $1 AND counter', [mine.tenantId, day]);
      await c.query('UPDATE payments p SET at = $2 FROM orders o WHERE o.id = p.order_id AND o.tenant_id = $1 AND o.counter', [mine.tenantId, day]);
      await c.query(`UPDATE retail_moves SET at = $2 WHERE tenant_id = $1 AND kind = 'sold'`, [mine.tenantId, day]);
      for (const table of ['payments', 'retail_moves']) await c.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    });
    expect(await today()).toEqual({ count: 0, back: 0, total: 0 });
    const pen = await sold(mine, basket([PEN(mine), 1]), 4_500), [shemagh] = await linesOf(mine, number), [line] = await linesOf(mine, pen);
    expect(await takeBack(mine.desk, number, back({ back: { [shemagh!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 12_000, due: 0 } }, mine))).toMatchObject({ ok: true });
    expect(await today()).toEqual({ count: 1, back: 1, total: 4_500 - 12_000 });
    // On the dashboard, what stays of it is still of the week it was sold in; this week has the pen and the shop's own order.
    const weeks = async () => ((await getDashboard(mine.owner)).sales ?? []).filter((w) => w.amount).map((w) => w.amount);
    expect(await weeks()).toEqual([12_000, 28_000 + 4_500]);
    // The pen comes back too, at the other showroom: what each gave back is its own.
    expect(await takeBack(mine.desk, pen, { ...back({ back: { [line!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 4_500, due: 0 } }, mine), branchId: mine.other })).toMatchObject({ ok: true });
    expect([await today(), await today(mine.branchId), await today(mine.other)]).toEqual([{ count: 1, back: 2, total: -12_000 }, { count: 1, back: 1, total: 4_500 - 12_000 }, { count: 0, back: 1, total: -4_500 }]);
  });

  it('is at the price it was sold at, with its share of the discount', async () => {
    const number = await sold(shop, basket([S58(shop), 2]), 20_000, { discount: 4_000 }, shop.owner), [line] = await linesOf(shop, number), item = itemOf(shop, 'شماغ'), fields = await itemFields(shop.owner, item);
    expect(await saveItem(shop.owner, item, { ...fields!, price: '150' })).toEqual({ ok: true });
    const done = await takeBack(shop.desk, number, back({ back: { [line!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 10_000, due: 0 } }, shop));
    expect(done).toMatchObject({ ok: true, back: 10_000 });
    if (!done.ok || done.sale === null) throw new Error('nothing stays');
    expect((await view(shop, done.sale)).items).toMatchObject([{ quantity: 1, unitPrice: 12_000, discount: { nameAr: 'خصم', amount: 2_000 }, total: 10_000 }]);
    expect(await saveItem(shop.owner, item, { ...fields!, price: '120' })).toEqual({ ok: true });
  });

  it('of cloth comes back whole, to the showroom the customer comes to, whose drawer gives the money', async () => {
    const number = await sold(shop, basket([METRES(shop), 250]), 20_000), [line] = await linesOf(shop, number), whole = { [line!.id]: { quantity: 1, damaged: 0 } };
    expect(line).toMatchObject({ whole: true, quantity: 1, total: 20_000 });
    expect(await takeBack(shop.desk, number, { ...back({ back: whole, shown: { back: 20_000, due: 0 } }, shop), branchId: shop.other })).toMatchObject({ ok: true, sale: null });
    const refund = (await cashDrawer(shop.owner, shop.other)).payments;
    expect(refund).toMatchObject([{ orderNumber: number, kind: 'refund', amount: -20_000 }]);
    expect((await itemView(shop.owner, itemOf(shop, 'قماش بالمتر')))?.moves[0]).toMatchObject({ kind: 'back', quantity: 250, branch: { nameAr: 'معرض ثانٍ' }, sale: number });
  });

  it('shows what is on the shelves where the customer stands: the desk’s own showroom, or the one that is asked for', async () => {
    await count(shop, S58(shop), '9');
    await count(shop, S58(shop), '4', shop.other);
    const number = await sold(shop, basket([S58(shop), 1]), 12_000), there = { ...shop.desk, branchId: shop.other };
    const seen = async (viewer: Viewer, asked: string | null) => { const b = await backView(viewer, number, asked); return [b?.branchId, b?.goods.flatMap((g) => g.sizes).find((s) => s.id === S58(shop))?.has]; };
    // Sold in the first, brought back to the second.
    expect(await seen(there, null)).toEqual([shop.other, 4]);
    expect(await seen(there, shop.branchId)).toEqual([shop.branchId, 8]);
    // The owner stands anywhere: it is where it was sold, until another is chosen.
    expect(await seen({ ...shop.owner, branchId: shop.other }, null)).toEqual([shop.branchId, 8]);
    expect(await seen(shop.owner, shop.other)).toEqual([shop.other, 4]);
    expect(await seen(shop.owner, randomUUID())).toEqual([shop.branchId, 8]);
  });

  it('says what is wrong, and changes nothing', async () => {
    const number = await sold(shop, basket([S58(shop), 2]), 24_000), [line] = await linesOf(shop, number), id = line!.id, before = await has(shop, S58(shop));
    const tried = async (over: Partial<BackInput>) => (await takeBack(shop.desk, number, back({ back: { [id]: { quantity: 1, damaged: 0 } }, shown: { back: 12_000, due: 0 }, ...over }, shop)) as { reason?: string }).reason;
    expect(await tried({ back: { [id]: { quantity: 3, damaged: 0 } } })).toBe('invalid');
    expect(await tried({ back: { [id]: { quantity: 1, damaged: 2 } } })).toBe('invalid');
    expect(await tried({ back: { [randomUUID()]: { quantity: 1, damaged: 0 } } })).toBe('invalid');
    expect(await tried({ back: {} })).toBe('nothing');
    expect(await tried({ branchId: randomUUID() })).toBe('branch');
    expect(await tried({ instead: basket([randomUUID(), 1]) })).toBe('gone');
    expect(await tried({ instead: 'x' })).toBe('invalid');
    expect(await tried({ instead: basket([PEN(shop), 501]) })).toBe('invalid');
    expect(await tried({ reason: 'م'.repeat(201) })).toBe('tooLong');
    expect(await tried({ method: 'later' })).toBe('method');
    expect([await has(shop, S58(shop)), (await view(shop, number)).state]).toEqual([before, 'delivered']);
    // An order of thobes isn't a sale: it is cancelled on its own page.
    const first = await thobes(shop);
    expect(await takeBack(shop.desk, first, back({ back: {}, shown: { back: 0, due: 0 } }, shop))).toEqual({ ok: false, reason: 'notFound' });
    expect(await backView(shop.desk, first)).toBeNull();
  });

  it('is written once in the shop’s record, with what it came to', async () => {
    const log = (await activityLog(shop.owner, 'all', null)).entries.map((e) => e.action);
    expect(log).toEqual(expect.arrayContaining(['order.sold', 'order.taken_back', 'retail.counted']));
  });
});

describe('a branch that closes', () => {
  it('is emptied first: what is on its shelves would be in no list any more', async () => {
    const shop = await newShop('R18', { modules: ['buy'] }), size = S58(shop), item = itemOf(shop, 'شماغ'), row = await withTenant(shop.tenantId, (tx) => tx.branch.findUniqueOrThrow({ where: { id: shop.other } }));
    const close = (active = false) => saveBranch(shop.owner, shop.other, { nameAr: row.nameAr, nameEn: row.nameEn, kind: 'showroom', phone: row.phone, address: row.address, active });
    const known = async () => (await withTenant(shop.tenantId, (tx) => goods(tx))).find((g) => g.id === size)?.free;
    await count(shop, size, '6');
    await count(shop, size, '3', shop.other);
    await count(shop, PEN(shop), '2', shop.other);
    expect(await close()).toEqual({ ok: false, reason: 'hasGoods', products: 2 });
    expect(await moveGoods(shop.owner, item, { size, from: shop.other, to: shop.branchId, quantity: '3' })).toMatchObject({ ok: true });
    expect(await close()).toEqual({ ok: false, reason: 'hasGoods', products: 1 });
    await count(shop, PEN(shop), '0', shop.other);
    expect(await close()).toMatchObject({ ok: true });
    expect(await known()).toBe(9_000);
    // Closed while the section was off, with something in it: that isn't there to be sold, nor taken off what is to be bought.
    expect(await close(true)).toMatchObject({ ok: true });
    await count(shop, size, '5', shop.other);
    expect(await known()).toBe(14_000);
    expect(await switchModule(shop.owner, 'retail', false)).toEqual({ ok: true });
    expect(await close()).toMatchObject({ ok: true });
    expect(await switchModule(shop.owner, 'retail', true)).toEqual({ ok: true });
    expect(await known()).toBe(9_000);
  });
});

describe('what it costs and earns', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R8'); });
  const earned = async (over: { branchId?: string } = {}) => earnedView(shop.owner, { month: null, branchId: over.branchId ?? null });
  const each = async (name: string) => (await itemView(shop.owner, itemOf(shop, name)))?.cost?.each ?? null;

  it('is the average of what is there, before VAT, and a sale keeps the cost of its day', async () => {
    const size = S58(shop);
    await sold(shop, basket([size, 1]), 12_000);
    expect(await earned()).toMatchObject({ vat: true, sales: 10_435, earned: 0, cost: 0, unpriced: 1, rows: [{ nameAr: 'شماغ', sold: 1, sales: 10_435, cost: null }] });
    await count(shop, size, '10');
    // Typed after the sale: what was sold before anybody knew takes it.
    expect(await saveCost(shop.owner, itemOf(shop, 'شماغ'), '60')).toEqual({ ok: true });
    expect(await earned()).toMatchObject({ cost: 6_000, earned: 4_435, unpriced: 0 });
    // Ten at 60 are there, and ten come at 80: 70 each.
    expect(await takeInGoods(shop.owner, shop.branchId, [{ id: size, quantity: '10', cost: '80' }])).toEqual({ ok: true, sizes: 1 });
    expect(await each('شماغ')).toBe(7_000);
    await sold(shop, basket([size, 2]), 24_000);
    expect(await earned()).toMatchObject({ sales: 31_305, cost: 20_000, earned: 11_305, rows: [{ sold: 3 }] });
    expect(await itemView(shop.owner, itemOf(shop, 'شماغ'))).toMatchObject({ cost: { each: 7_000, typed: '70', earned: 3_435, vat: true, byHand: false, used: true } });
    expect(await saveCost(shop.owner, itemOf(shop, 'شماغ'), '')).toEqual({ ok: false, reason: 'required' });
    expect(await saveCost(shop.owner, itemOf(shop, 'شماغ'), '-1')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('counts from now on when somebody types it, and for what was sold before only when the old one was a mistake', async () => {
    const small = await newShop('R14'), item = itemOf(small, 'قلم'), pen = PEN(small);
    const cost = async () => (await earnedView(small.owner, { month: null, branchId: null })).cost, card = async () => (await itemView(small.owner, item))?.cost;
    expect(await card()).toMatchObject({ each: null, byHand: false, used: false });
    expect(await saveCost(small.owner, item, '20')).toEqual({ ok: true });
    // Nothing was sold yet: a slip is put right in its place, without a question.
    expect(await card()).toMatchObject({ each: 2_000, byHand: true, used: false });
    expect(await saveCost(small.owner, item, '25')).toEqual({ ok: true });
    await sold(small, basket([pen, 2]), 9_000);
    expect(await cost()).toBe(5_000);
    // Its supplier asks for more from now on: what was sold keeps its own.
    expect(await card()).toMatchObject({ each: 2_500, used: true });
    expect(await saveCost(small.owner, item, '30')).toEqual({ ok: true });
    expect(await cost()).toBe(5_000);
    await sold(small, basket([pen, 1]), 4_500);
    expect(await cost()).toBe(8_000);
    // The last one was a mistake: only what was sold at it changes.
    expect(await saveCost(small.owner, item, '40', true)).toEqual({ ok: true });
    expect(await cost()).toBe(9_000);
    // One that came with goods stays as it came, and what is typed counts from the same moment.
    expect(await takeInGoods(small.owner, small.branchId, [{ id: pen, quantity: '10', cost: '50' }])).toEqual({ ok: true, sizes: 1 });
    await sold(small, basket([pen, 1]), 4_500);
    expect(await card()).toMatchObject({ each: 5_000, byHand: false, used: true });
    expect(await cost()).toBe(14_000);
    expect(await saveCost(small.owner, item, '60', true)).toEqual({ ok: true });
    expect([await cost(), (await card())?.byHand]).toEqual([15_000, true]);
  });

  it('is told after a first sale without one: that sale takes the first, and keeps it', async () => {
    const small = await newShop('R15'), item = itemOf(small, 'قلم'), cost = async () => (await earnedView(small.owner, { month: null, branchId: null })).cost;
    await sold(small, basket([PEN(small), 1]), 4_500);
    expect(await saveCost(small.owner, item, '20')).toEqual({ ok: true });
    expect(await cost()).toBe(2_000);
    // Nothing was sold since it was typed, and yet a sale has it.
    expect((await itemView(small.owner, item))?.cost?.used).toBe(true);
    expect(await saveCost(small.owner, item, '30')).toEqual({ ok: true });
    expect(await cost()).toBe(2_000);
  });

  it('counts what a first count finds as there before what came', async () => {
    const small = await newShop('R16'), item = itemOf(small, 'قلم'), pen = PEN(small), each = async () => (await itemView(small.owner, item))?.cost?.each;
    expect(await saveCost(small.owner, item, '40')).toEqual({ ok: true });
    // Nobody knows yet what was there: ten that come at 60 say what one costs.
    expect(await takeInGoods(small.owner, small.branchId, [{ id: pen, quantity: '10', cost: '60' }])).toEqual({ ok: true, sizes: 1 });
    expect(await each()).toBe(6_000);
    // Forty are found: thirty were there at 40.
    expect(await count(small, pen, '40')).toMatchObject({ ok: true });
    expect(await each()).toBe(4_500);
    // A count after that is what was found or lost since: the average stays.
    expect(await count(small, pen, '50')).toMatchObject({ differed: 1 });
    expect(await each()).toBe(4_500);
  });

  it('is taken off again with what comes back, and what is lost is said apart', async () => {
    const size = S58(shop), before = await earned(), number = await sold(shop, basket([size, 2]), 24_000), [line] = await linesOf(shop, number);
    expect(await takeBack(shop.desk, number, back({ back: { [line!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 12_000, due: 0 } }, shop))).toMatchObject({ ok: true });
    expect(await earned()).toMatchObject({ sales: before.sales + 10_435, cost: before.cost + 7_000, lost: 0 });
    expect(await writeOff(shop.owner, itemOf(shop, 'شماغ'), { size, from: shop.branchId, quantity: '1', reason: 'damaged' })).toEqual({ ok: true });
    expect(await writeOff(shop.owner, itemOf(shop, 'شماغ'), { size, from: shop.branchId, quantity: '1', reason: 'mistake' })).toEqual({ ok: true });
    expect((await earned()).lost).toBe(7_000);
    const has0 = await has(shop, size);
    expect(await count(shop, size, String((has0 ?? 0) - 2))).toMatchObject({ differed: 1 });
    expect((await earned()).lost).toBe(21_000);
    expect(await earned({ branchId: shop.other })).toMatchObject({ rows: [], sales: 0, lost: 0 });
  });

  it('counts metres by the metre, and has no VAT to take off in a shop that isn’t registered', async () => {
    const small = await newShop('R9', { vat: false });
    expect(await takeInGoods(small.owner, small.branchId, [{ id: METRES(small), quantity: '10', cost: '30' }])).toEqual({ ok: true, sizes: 1 });
    await sold(small, basket([METRES(small), 350]), 28_000);
    expect(await earnedView(small.owner, { month: null, branchId: null })).toMatchObject({ vat: false, sales: 28_000, cost: 10_500, earned: 17_500, rows: [{ unit: 'metre', sold: 350 }] });
  });
});

/* ------------------------------------------------------------------ With the other sections */

describe('with purchasing', () => {
  let shop: Shop;
  let supplier: string;
  let first: number;
  beforeAll(async () => {
    shop = await newShop('R10', { modules: ['buy'] });
    const saved = await saveSupplier(shop.owner, null, supplierInput('مؤسسة الشمغ'));
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    supplier = saved.id;
  });
  const page = async (number: number) => { const p = await orderPage(shop.owner, number); if (!p) throw new Error('no order'); return p; };
  async function order(lines: Parameters<typeof saveOrder>[2]['lines'], branchId = shop.branchId): Promise<number> {
    const made = await saveOrder(shop.owner, null, { supplierId: supplier, branchId, expectedOn: addDays(TODAY, 3), note: '', lengths: 'm', lines });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect(await markSent(shop.owner, made.number)).toEqual({ ok: true });
    return made.number;
  }
  const came = async (number: number, counts: string[]) => {
    const lines = (await page(number)).lines, got = await receiveGoods(shop.owner, number, { lengths: 'm', lines: Object.fromEntries(lines.map((l, i) => [l.id, { count: counts[i] ?? '', content: l.unit === 'pack' ? '12' : '', rolls: [] }])), exchange: false, theirNumber: '', billDay: TODAY, billTotal: '' });
    if (!got.ok) throw new Error(JSON.stringify(got));
    return got.receiptId;
  };

  it('they are ordered like the rest, and what comes is on the shelf at its cost', async () => {
    const size = S58(shop);
    const number = (first = await order([{ good: `goods:${size}`, name: '', unit: 'pack', count: '2', content: '12', price: '720' }, { good: `goods:${PEN(shop)}`, name: '', unit: 'piece', count: '10', content: '', price: '20' }]));
    expect(await page(number)).toMatchObject({ lines: [{ kind: 'goods', nameAr: 'شماغ (58)' }, { kind: 'goods', nameAr: 'قلم' }], totals: { net: 164_000 } });
    expect((await itemView(shop.desk, itemOf(shop, 'شماغ')))?.sizes.find((s) => s.id === size)?.coming).toEqual([{ number, expectedOn: addDays(TODAY, 3), quantity: 24, count: 2 }]);
    const receipt = await came(number, ['1', '10']);
    // Nobody counted before, and nothing was sold: what came is what there is.
    expect([await has(shop, size), await has(shop, PEN(shop))]).toEqual([12, 10]);
    expect(await itemView(shop.owner, itemOf(shop, 'شماغ'))).toMatchObject({ cost: { each: 6_000 }, moves: [{ kind: 'in', quantity: 12, ref: `PO-${number}` }] });
    // Undone, it was never there; and it can't be once some of it was sold.
    expect(await undoGoods(shop.owner, number, receipt)).toMatchObject({ ok: true });
    expect([await has(shop, size), await has(shop, PEN(shop))]).toEqual([0, 0]);
    expect((await itemView(shop.owner, itemOf(shop, 'شماغ')))?.cost?.each).toBeNull();
    const again = await came(number, ['2', '10']);
    await sold(shop, basket([size, 1]), 12_000);
    expect(await undoGoods(shop.owner, number, again)).toMatchObject({ ok: false });
    expect(await has(shop, size)).toBe(23);
  });

  it('they go back to who sold them, and a price put right is put right in what they cost', async () => {
    const size = sizeOf(shop, 'شماغ', '60'), number = await order([{ good: `goods:${size}`, name: '', unit: 'piece', count: '10', content: '', price: '' }]), [line] = (await page(number)).lines;
    await came(number, ['10']);
    expect(await has(shop, size)).toBe(10);
    await sold(shop, basket([size, 1]), 12_000);
    const before = (await earnedView(shop.owner, { month: null, branchId: null })).cost;
    expect(await setPrices(shop.owner, number, { [line!.id]: '50' })).toMatchObject({ ok: true });
    // 23 at 60, then ten at 50.
    expect((await itemView(shop.owner, itemOf(shop, 'شماغ')))?.cost?.each).toBe(5_697);
    expect((await earnedView(shop.owner, { month: null, branchId: null })).cost).toBe(before - 303);
    const went = await returnGoods(shop.owner, number, { lineId: line!.id, rolls: [], count: '2', reason: 'flaw', way: 'back', amount: '', expectedOn: addDays(TODAY, 3) });
    expect(went).toMatchObject({ ok: true });
    expect(await has(shop, size)).toBe(7);
    expect((await itemView(shop.owner, itemOf(shop, 'شماغ')))?.moves[0]).toMatchObject({ kind: 'off', reason: 'returned', quantity: -2 });
    expect((await earnedView(shop.owner, { month: null, branchId: null })).lost).toBe(0);
  });

  it('what goes back takes its own cost with it, and a reduction is of what the shop had of them when it was agreed', async () => {
    const small = await newShop('R19', { modules: ['buy'] }), item = itemOf(small, 'قلم'), pen = PEN(small);
    const seller = await saveSupplier(small.owner, null, supplierInput('مؤسسة الأقلام'));
    if (!seller.ok) throw new Error(JSON.stringify(seller));
    const buy = async (count: string, price: string) => {
      const made = await saveOrder(small.owner, null, { supplierId: seller.id, branchId: small.branchId, expectedOn: addDays(TODAY, 3), note: '', lengths: 'm', lines: [{ good: `goods:${pen}`, name: '', unit: 'piece', count, content: '', price }] });
      if (!made.ok) throw new Error(JSON.stringify(made));
      expect(await markSent(small.owner, made.number)).toEqual({ ok: true });
      const line = (await orderPage(small.owner, made.number))!.lines[0]!.id;
      const come = (n: string) => receiveGoods(small.owner, made.number, { lengths: 'm', lines: { [line]: { count: n, content: '', rolls: [] } }, exchange: false, theirNumber: '', billDay: TODAY, billTotal: '' });
      const goes = (count: string, over: Partial<ReturnInput> = {}) => returnGoods(small.owner, made.number, { lineId: line, rolls: [], count, reason: 'flaw', way: 'back', amount: '', expectedOn: addDays(TODAY, 3), ...over });
      const went = async () => (await orderPage(small.owner, made.number))!.deliveries.flatMap((d) => d.went);
      return { number: made.number, come, goes, went };
    };
    const each = async () => (await itemView(small.owner, item))?.cost?.each, cost = async () => (await earnedView(small.owner, { month: null, branchId: null })).cost;

    const first = await buy('10', '60'), second = await buy('10', '80');
    expect([await first.come('10'), await second.come('10')]).toMatchObject([{ ok: true }, { ok: true }]);
    await sold(small, basket([pen, 3]), 13_500);
    expect([await each(), await cost()]).toEqual([7_000, 21_000]);
    // Five of the ten at 80 go back: ten at 60 and five at 80 are what the shop bought.
    expect(await second.goes('5')).toEqual({ ok: true, count: 5 });
    expect([await each(), await cost(), await has(small, pen)]).toEqual([6_667, 20_001, 12]);
    // SAR 40 before VAT is agreed off the five it kept: 72 each.
    expect(await second.goes('5', { way: 'less', amount: '46' })).toEqual({ ok: true, count: 0 });
    expect(await each()).toBe(6_400);
    // The five didn't go back after all: 76 each, for it was agreed for all ten.
    const back = (await second.went()).find((m) => m.kind === 'back')!;
    expect(await undoReturn(small.owner, second.number, back.id)).toEqual({ ok: true });
    expect([await each(), await has(small, pen)]).toEqual([6_800, 17]);
    // All ten of them go: only the others were ever bought.
    expect(await second.goes('10')).toEqual({ ok: true, count: 10 });
    expect([await each(), await has(small, pen), await cost()]).toEqual([6_000, 7, 18_000]);
    // Seven are left of the first ten, and ten can't go back.
    expect(await first.goes('10')).toEqual({ ok: false, reason: 'invalid', problems: { count: 'gone' } });

    // What came in two deliveries: each has its part of what was agreed, and none costs less than nothing.
    const third = await buy('10', '20');
    expect([await third.come('9'), await third.come('1')]).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await third.goes('10', { way: 'less', amount: '115' })).toEqual({ ok: true, count: 0 });
    expect((await third.went()).map((m) => m.amount)).toEqual([1_150, 10_350]);
    // Seven at 60, then nine at 10 and one at 10.
    expect(await each()).toBe(3_059);
  });

  it('those under their minimum are in what to order', async () => {
    const item = itemOf(shop, 'قلم'), fields = await itemFields(shop.owner, item);
    expect(await saveItem(shop.owner, item, { ...fields!, min: '15' })).toEqual({ ok: true });
    const need = await needList(shop.owner);
    expect(JSON.stringify(need)).toContain(PEN(shop));
    // With their section off they are nobody's to order; the order they are in keeps its lines.
    expect(await switchModule(shop.owner, 'retail', false)).toEqual({ ok: true });
    expect(JSON.stringify(await needList(shop.owner))).not.toContain(PEN(shop));
    expect((await page(first)).lines.map((l) => l.nameAr)).toEqual(['شماغ (58)', 'قلم']);
    expect(await switchModule(shop.owner, 'retail', true)).toEqual({ ok: true });
  });
});

describe('with the accounts', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('R11', { modules: ['books'] }); });
  const stands = async (account: Account) => withTenant(shop.tenantId, async (tx) => (await tx.booksLine.aggregate({ where: { account }, _sum: { amount: true } }))._sum.amount ?? 0);

  it('what a product cost counts in the month it is sold, on its own line, and pieces are thobes alone', async () => {
    const start = await monthView(shop.owner, null), size = S58(shop);
    expect(await takeInGoods(shop.owner, shop.branchId, [{ id: size, quantity: '10', cost: '60' }])).toMatchObject({ ok: true });
    await sold(shop, basket([size, 3]), 36_000);
    await sold(shop, basket([PEN(shop), 1]), 4_500);
    const month = await monthView(shop.owner, null);
    expect(month.figures.sales - start.figures.sales).toBe(31_304 + 3_913);
    expect(month).toMatchObject({ goodsSales: 35_217, figures: { goods: 18_000 }, unpricedGoods: 1, pieces: start.pieces, ways: { retail: true } });
    expect(month.costs).toEqual(expect.arrayContaining([{ key: 'goods', amount: 18_000 }]));
    // Another whose cost nobody knows, sold in the other showroom: one that comes back leaves nothing to ask about, one that stays makes two.
    const cloth = await sold(shop, basket([METRES(shop), 100]), 8_000, { branchId: shop.other }), [metre] = await linesOf(shop, cloth);
    expect((await monthView(shop.owner, null)).unpricedGoods).toBe(2);
    expect(await takeBack(shop.desk, cloth, back({ back: { [metre!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 8_000, due: 0 } }, shop))).toMatchObject({ ok: true });
    expect(await monthView(shop.owner, null)).toMatchObject({ goodsSales: 35_217, figures: { goods: 18_000 }, unpricedGoods: 1 });
    // By order: a sale isn't one of the thobes'.
    expect((await ordersView(shop.owner, null)).orders).toEqual([]);
    expect(await writeOff(shop.owner, itemOf(shop, 'شماغ'), { size, from: shop.branchId, quantity: '1', reason: 'damaged' })).toEqual({ ok: true });
    expect((await monthView(shop.owner, null)).figures).toMatchObject({ goods: 18_000, losses: 6_000 });
  });

  it('what is bought to sell is no cost of the month it is bought in', async () => {
    const before = await monthView(shop.owner, null);
    expect((await expenseForm(shop.owner, null)).kinds).toContain('goods');
    expect(await recordExpense(shop.owner, { what: 'شمغ للبيع', kind: 'goods', amount: '1150', invoice: true, from: 'bank_transfer', day: TODAY, branch: '', monthly: false })).toMatchObject({ ok: true });
    const after = await monthView(shop.owner, null);
    expect(after.figures.profit).toBe(before.figures.profit);
    expect(await stands('stock')).toBe(100_000);
  });

  it('a supplier’s invoice that no order says anything of says what it was for: products cost nothing until they are sold', async () => {
    const shop = await newShop('R17', { modules: ['buy', 'books'] });
    const made = await saveSupplier(shop.owner, null, supplierInput('بيت الشماغ'));
    if (!made.ok) throw new Error(JSON.stringify(made));
    const bill = (over: Partial<SaveBillInput> = {}): SaveBillInput => ({ kind: 'invoice', supplierId: made.id, number: 'SH-1', day: TODAY, dueOn: '', total: '1,150', vat: '', note: '', receipts: [], order: '', creditsId: '', bought: '', ...over });
    const costs = async () => { const { figures } = await monthView(shop.owner, null); return [figures.cloth, figures.goods]; }, asks = async () => (await billForm(shop.owner, { supplierId: made.id }))?.asks;
    const before = await costs();
    expect(await asks()).toEqual({ bought: null });
    expect(await saveBill(shop.owner, null, bill())).toEqual({ ok: false, reason: 'invalid', problems: { bought: 'required' }, other: null });
    expect(await saveBill(shop.owner, null, bill({ bought: 'thread' }))).toMatchObject({ ok: false, problems: { bought: 'required' } });
    const products = await saveBill(shop.owner, null, bill({ bought: 'goods' }));
    if (!products.ok) throw new Error(JSON.stringify(products));
    expect(await costs()).toEqual(before);
    // The next one is taken to be for the same, until somebody says otherwise.
    expect(await asks()).toEqual({ bought: 'goods' });
    expect((await billPage(shop.owner, products.id))?.bought).toBe('goods');
    // A credit note for it needs no answer: it takes back what its invoice was for.
    expect(await saveBill(shop.owner, null, bill({ kind: 'credit', number: 'CN-1', total: '230', creditsId: products.id }))).toMatchObject({ ok: true });
    expect(await costs()).toEqual(before);
    // One for cloth is a cost at once in a shop that keeps no stock of it. It was thread and buttons after all, then products: put right, so are the accounts.
    const cloth = await saveBill(shop.owner, null, bill({ number: 'SH-2', bought: 'cloth' }));
    if (!cloth.ok) throw new Error(JSON.stringify(cloth));
    expect(await costs()).toEqual([(before[0] ?? 0) + 100_000, before[1]]);
    expect(await saveBill(shop.owner, cloth.id, bill({ number: 'SH-2', bought: 'goods' }))).toMatchObject({ ok: true });
    expect(await costs()).toEqual(before);
    // With the products off nobody is asked, and what was said is kept.
    expect(await switchModule(shop.owner, 'retail', false)).toEqual({ ok: true });
    expect(await asks()).toBeNull();
    expect(await saveBill(shop.owner, cloth.id, bill({ number: 'SH-2B' }))).toMatchObject({ ok: true });
    expect((await billPage(shop.owner, cloth.id))?.bought).toBe('goods');
    expect(await saveBill(shop.owner, null, bill({ number: 'SH-3' }))).toMatchObject({ ok: true });
  });

  it('a month that is closed has it written, by showroom; what is told of it later is written after it', async () => {
    const old = await newShop('R13', { modules: ['books'] }), size = S58(old), lines = (source: string) => withTenant(old.tenantId, (tx) => tx.booksLine.findMany({ where: { source }, orderBy: [{ day: 'asc' }, { account: 'asc' }, { amount: 'asc' }], select: { account: true, amount: true, branchId: true } }));
    // Sold last month in both showrooms, before anybody said what one costs; one was damaged there too.
    for (const [branchId, q] of [[old.branchId, 2], [old.other, 1]] as const) await sold(old, basket([size, q]), 12_000 * q, { branchId });
    expect(await writeOff(old.owner, itemOf(old, 'شماغ'), { size, from: old.branchId, quantity: '1', reason: 'damaged' })).toEqual({ ok: true });
    await asOwner(async (c) => {
      const day = new Date(`${LAST}-15T09:00:00Z`);
      await c.query('ALTER TABLE retail_moves DISABLE TRIGGER USER');
      await c.query('UPDATE retail_moves SET at = $2 WHERE tenant_id = $1 AND kind IN ($3, $4)', [old.tenantId, day, 'sold', 'off']);
      await c.query('ALTER TABLE retail_moves ENABLE TRIGGER USER');
    });
    expect(await monthView(old.owner, LAST)).toMatchObject({ figures: { goods: 0, losses: 0 }, unpricedGoods: 1 });
    expect(await saveCost(old.owner, itemOf(old, 'شماغ'), '60')).toEqual({ ok: true });
    expect(await filesView(old.owner, LAST)).toMatchObject({ usedWaits: { amount: 24_000, what: 'goods' }, closable: true });
    expect(await closeMonth(old.owner, LAST)).toEqual({ ok: true, month: LAST });
    const written = await lines('used');
    expect(written.reduce((s, l) => s + l.amount, 0)).toBe(0);
    expect(written.map((l) => [l.account, l.branchId, l.amount])).toEqual(expect.arrayContaining([['goods', old.branchId, 12_000], ['goods', old.other, 6_000], ['loss', old.branchId, 6_000]]));
    expect(await monthView(old.owner, LAST)).toMatchObject({ closed: true, figures: { goods: 18_000, losses: 6_000 } });
    // One cost 70 after all, the owner says later: the month that was closed stays, and the difference is this month's.
    expect(await saveCost(old.owner, itemOf(old, 'شماغ'), '70', true)).toEqual({ ok: true });
    expect(await monthView(old.owner, LAST)).toMatchObject({ figures: { goods: 18_000, losses: 6_000 } });
    expect(await monthView(old.owner, null)).toMatchObject({ figures: { goods: 3_000, losses: 1_000 } });
    // Opened again, it is worked out with what is known now.
    expect(await reopenMonth(old.owner)).toEqual({ ok: true, month: LAST });
    expect(await monthView(old.owner, LAST)).toMatchObject({ figures: { goods: 21_000, losses: 7_000 } });
  });
});

describe('with every section on', () => {
  it('a sale goes through, and marketing doesn’t take it for a thobe', async () => {
    const shop = await newShop('R12', { modules: ['stock', 'buy', 'team', 'books', 'reach'] }), id = await customer(shop, 'نايف');
    await count(shop, S58(shop), '5');
    const number = await sold(shop, basket([S58(shop), 1]), 12_000, { customerId: id }), [line] = await linesOf(shop, number);
    const people = await withTenant(shop.tenantId, (tx) => loadPeople(tx, NOW));
    expect(people.find((p) => p.id === id)?.facts).toMatchObject({ lastOrder: null, yearPieces: 0 });
    expect(await takeBack(shop.desk, number, back({ back: { [line!.id]: { quantity: 1, damaged: 0 } }, shown: { back: 12_000, due: 0 } }, shop))).toMatchObject({ ok: true, sale: null });
    expect(await has(shop, S58(shop))).toBe(5);
    expect((await monthView(shop.owner, null)).figures.goods).toBe(0);
  });
});
