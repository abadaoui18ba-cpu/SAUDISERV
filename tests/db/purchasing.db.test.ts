/**
 * Purchasing through its real services, as the app's database role (decisions 431 to 446): suppliers,
 * purchase orders, goods that come and go back, the suppliers' invoices and what they are paid, what to
 * order, and who sees what. What it does to the stock and to a showroom's drawer is checked there.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { ROLES, type Role } from '@/domain/roles';
import { activityLog } from '@/server/activity';
import { cashDrawer, closeDay } from '@/server/drawer';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { billForm, billList, billPage, purchaseRecords, removeBill, saveBill, type SaveBillInput } from '@/server/modules/buy/bills';
import { orderForm } from '@/server/modules/buy/form';
import { receiveGoods, receivePage, returnGoods, returnPage, undoGoods, undoReturn, type ReceiveInput, type ReturnInput } from '@/server/modules/buy/goods';
import { needList } from '@/server/modules/buy/need';
import { endOrder, markSent, orderList, orderPage, reopenOrder, saveOrder, setExpected, setPrices, type LineInput, type OrderInput } from '@/server/modules/buy/orders';
import { paySupplier, undoPayment } from '@/server/modules/buy/payments';
import { recordPage } from '@/server/modules/buy/record';
import { saveSupplier, supplierFields, supplierList, supplierPage } from '@/server/modules/buy/suppliers';
import { clothChoices, clothList, clothPage, rollPage, saveCloth, writeOff } from '@/server/modules/stock/cloths';
import { addSupply, saveSupply, supplyFields, supplyList } from '@/server/modules/stock/supplies';
import { PermissionError, type Viewer } from '@/server/permissions';
import { withTenant } from '@/server/tenant';
import { asOwner, createShop, dropShops, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

const TODAY = riyadhDay(new Date());

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  cutter: Viewer;
  tailor: Viewer;
}

/** A shop registered for VAT, with the stock and purchasing on. createShop() leaves an old supplier, purchase order PO-1 and its paid invoice T-1. */
async function newShop(label: string, { stock = true, vat = true } = {}): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  await asOwner((c) => c.query('UPDATE tenants SET vat_number = $2, no_vat = $3 WHERE id = $1', [shop.tenantId, vat ? '300000000000003' : null, !vat]));
  if (stock) expect(await switchModule(owner, 'stock', true)).toEqual({ ok: true });
  expect(await switchModule(owner, 'buy', true)).toEqual({ ok: true });
  return { ...shop, owner, reception: await viewer('reception'), cutter: await viewer('cutter'), tailor: await viewer('tailor') };
}

const SUPPLIER = { nameAr: 'مؤسسة نجد للأقمشة', nameEn: 'Najd Weave', person: 'أبو فهد', mobile: '0551234821', place: '', sells: 'أقمشة', vatNumber: '310000000000003', iban: '', creditDays: '30', language: 'ar', notes: '', active: true, opening: '' };

async function newSupplier(shop: Shop, over: Partial<typeof SUPPLIER> = {}): Promise<string> {
  const saved = await saveSupplier(shop.owner, null, { ...SUPPLIER, ...over });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  return saved.id;
}

async function newCloth(shop: Shop, over: Partial<{ nameAr: string; minMetres: string; rollMetres: string; supplier: string }> = {}): Promise<string> {
  const saved = await saveCloth(shop.owner, null, { nameAr: 'توراي أبيض', nameEn: 'Toray white', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '25', minMetres: '', active: true, ...over });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  return saved.id;
}

const line = (good: string, count: string, over: Partial<LineInput> = {}): LineInput => ({ good, name: '', unit: 'roll', count, content: '25', price: '400', ...over });
const orderOf = (shop: Shop, supplierId: string, lines: LineInput[], over: Partial<OrderInput> = {}): OrderInput => ({ supplierId, branchId: shop.branchId, expectedOn: addDays(TODAY, 3), note: '', lengths: 'm', lines, ...over });

async function order(shop: Shop, supplierId: string, lines: LineInput[], { sent = true } = {}): Promise<number> {
  const saved = await saveOrder(shop.owner, null, orderOf(shop, supplierId, lines));
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  if (sent) expect(await markSent(shop.owner, saved.number)).toEqual({ ok: true });
  return saved.number;
}

const pageOf = async (shop: Shop, number: number, viewer: Viewer = shop.owner) => {
  const page = await orderPage(viewer, number);
  if (!page) throw new Error('no order');
  return page;
};

/** Rolls of an order's line, "metres" or "metres lot", or how many of what isn't measured. */
const goods = (lineId: string, ...typed: string[]): ReceiveInput['lines'] => ({
  [lineId]: { count: String(typed.length), content: '', rolls: typed.map((r) => { const [length = '', lot = ''] = r.split(' '); return { length, lot }; }) },
});
const delivery = (lines: ReceiveInput['lines'], over: Partial<ReceiveInput> = {}): ReceiveInput => ({ lengths: 'm', lines, exchange: false, theirNumber: '', billDay: TODAY, billTotal: '', ...over });

async function receive(shop: Shop, number: number, lines: ReceiveInput['lines'], over: Partial<ReceiveInput> = {}, viewer: Viewer = shop.owner): Promise<string> {
  const got = await receiveGoods(viewer, number, delivery(lines, over));
  if (!got.ok) throw new Error(JSON.stringify(got));
  return got.receiptId;
}

/** The numbers of the rolls that an order brought, in their order. */
const rollsOf = async (shop: Shop, number: number) => (await pageOf(shop, number)).deliveries.flatMap((d) => (d.undone ? [] : d.came.flatMap((m) => m.roll ?? []))).sort((a, b) => a - b);
const leftOf = async (shop: Shop, roll: number) => (await rollPage(shop.owner, roll))?.leftCm;

const bill = (supplierId: string, over: Partial<SaveBillInput> = {}): SaveBillInput => ({ kind: 'invoice', supplierId, number: 'NW-1', day: TODAY, dueOn: '', total: '1,150', vat: '', note: '', receipts: [], order: '', creditsId: '', ...over });
const pay = (over: Partial<Parameters<typeof paySupplier>[2]> = {}) => ({ amount: '100', from: 'bank_transfer', day: TODAY, note: '', ahead: false, billId: null, back: false, ...over });
const back = (lineId: string, over: Partial<ReturnInput> = {}): ReturnInput => ({ lineId, rolls: [], count: '', reason: 'flaw', way: 'back', amount: '', expectedOn: addDays(TODAY, 3), ...over });
const send = (print = 'a') => ({ key: randomUUID(), print });

describe('suppliers', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await newShop('buy-suppliers');
  });

  it('are kept with what the owner typed, and with what was owed before Khayt', async () => {
    const id = await newSupplier(shop, { opening: '3,000' });
    expect(await supplierFields(shop.owner, id)).toMatchObject({ nameEn: 'Najd Weave', mobile: '+966551234821', creditDays: 30, opening: false });
    const page = await supplierPage(shop.owner, id);
    expect(page).toMatchObject({ owed: 300_000, ahead: 0, due: { notYet: 300_000, late: 0, veryLate: 0 } });
    expect(page?.statement).toMatchObject([{ kind: 'opening', amount: 300_000, balance: 300_000 }]);
    expect(page?.open).toMatchObject([{ kind: 'opening', dueOn: addDays(TODAY, 30), open: 300_000 }]);
    // Said once: typed again with a change of its name, it isn't owed twice.
    expect(await saveSupplier(shop.owner, id, { ...SUPPLIER, nameEn: 'Najd', opening: '3,000' })).toEqual({ ok: true, id });
    expect((await supplierPage(shop.owner, id))?.owed).toBe(300_000);
    expect((await supplierList(shop.owner)).find((s) => s.id === id)).toMatchObject({ nameEn: 'Najd', owed: 300_000, late: 0, orders: 0, active: true });
  });

  it('are the owner’s alone, and never another shop’s', async () => {
    const id = await newSupplier(shop, { nameAr: 'مورد' });
    for (const viewer of [shop.reception, shop.cutter, shop.tailor]) {
      await expect(supplierList(viewer)).rejects.toThrow(PermissionError);
      await expect(supplierPage(viewer, id)).rejects.toThrow(PermissionError);
      await expect(saveSupplier(viewer, id, SUPPLIER)).rejects.toThrow(PermissionError);
    }
    const other = await newShop('buy-suppliers-other', { stock: false });
    expect(await supplierPage(other.owner, id)).toBeNull();
    expect(await saveSupplier(other.owner, id, SUPPLIER)).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveOrder(other.owner, null, orderOf(other, id, [line('other', '1', { name: 'أكياس', content: '' })]))).toMatchObject({ ok: false, reason: 'invalid', problems: { fields: { supplier: 'required' } } });
  });

  it('say what is wrong with what was typed, and save nothing', async () => {
    const before = (await supplierList(shop.owner)).length;
    expect(await saveSupplier(shop.owner, null, { ...SUPPLIER, nameAr: '', vatNumber: '12', opening: 'x' })).toEqual({ ok: false, reason: 'invalid', problems: { nameAr: 'required', vatNumber: 'invalid', opening: 'invalid' } });
    expect(await supplierList(shop.owner)).toHaveLength(before);
  });

  it('turn out to add VAT: their orders without an invoice follow, and so does what the rolls cost', async () => {
    const id = await newSupplier(shop, { nameAr: 'بلا ضريبة', vatNumber: '' });
    const cloth = await newCloth(shop, { nameAr: 'قماش الضريبة' });
    const number = await order(shop, id, [line(`cloth:${cloth}`, '1')]);
    expect(await pageOf(shop, number)).toMatchObject({ vatPercent: 0, totals: { net: 40_000, vat: 0, total: 40_000 } });
    await receive(shop, number, goods((await pageOf(shop, number)).lines[0]?.id ?? '', '25'));
    expect(await saveSupplier(shop.owner, id, { ...SUPPLIER, nameAr: 'بلا ضريبة' })).toEqual({ ok: true, id });
    expect(await pageOf(shop, number)).toMatchObject({ vatPercent: 15, totals: { net: 40_000, vat: 6_000, total: 46_000 } });
    // The shop takes the VAT off its own: the roll costs what it did.
    expect(await rollPage(shop.owner, (await rollsOf(shop, number))[0] ?? 0)).toMatchObject({ price: 40_000 });
  });
});

describe('a purchase order', () => {
  let shop: Shop;
  let supplier: string;
  let cloth: string;
  beforeAll(async () => {
    shop = await newShop('buy-orders');
    supplier = await newSupplier(shop);
    cloth = await newCloth(shop);
  });

  it('is a draft of the owner’s until it was sent, and then on its way', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '4'), line('other', '2', { name: 'أكياس تغليف', unit: 'pack', content: '', price: '' })], { sent: false });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'draft', late: false, totals: { net: 160_000, vat: 24_000, total: 184_000, unpriced: 1 }, lines: [{ nameAr: 'توراي أبيض', content: 2_500, toCome: 4, kept: 0 }, { kind: 'other', nameAr: 'أكياس تغليف' }] });
    expect(await orderPage(shop.cutter, number)).toBeNull();
    expect(await markSent(shop.owner, number)).toEqual({ ok: true });
    expect(await markSent(shop.owner, number)).toEqual({ ok: false, reason: 'over' });
    const list = await orderList(shop.owner, null);
    expect(list.open.map((o) => o.number)).toContain(number);
    expect(list.coming).toMatchObject({ count: 1, next: addDays(TODAY, 3), late: 0 });
    expect(list.money).toMatchObject({ coming: 184_000 });
    // PO-1 is createShop()'s, done long ago.
    expect(list.past.map((o) => o.number)).toEqual([1]);
  });

  it('shows the cutter what comes and not one amount', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
    const page = await pageOf(shop, number, shop.cutter);
    expect(page).toMatchObject({ state: 'sent', totals: null, bills: [], supplier: { mobile: null }, lines: [{ price: null, toCome: 1 }] });
    const list = await orderList(shop.cutter, null);
    expect(list.money).toBeNull();
    expect(list.open.every((o) => o.totals === null && o.state !== 'draft')).toBe(true);
    expect(JSON.stringify([page, list])).not.toContain('40000');
    for (const role of ROLES.filter((r) => r !== 'owner' && r !== 'cutter')) await expect(orderList({ ...shop.tailor, role }, null)).rejects.toThrow(PermissionError);
    for (const work of [saveOrder(shop.cutter, null, orderOf(shop, supplier, [])), markSent(shop.cutter, number), endOrder(shop.cutter, number), setPrices(shop.cutter, number, {}), returnPage(shop.cutter, number, 'x')]) await expect(work).rejects.toThrow(PermissionError);
  });

  it('says what is wrong, row by row, and saves nothing', async () => {
    const bad = await saveOrder(shop.owner, null, orderOf(shop, supplier, [line(`cloth:${cloth}`, '', { price: 'x' }), line('', '', { price: '', content: '' }), line('other', '3', { unit: '' }), line(`cloth:${randomUUID()}`, '1')], { expectedOn: addDays(TODAY, -1), branchId: '' }));
    expect(bad).toEqual({
      ok: false, reason: 'invalid',
      problems: { fields: { branch: 'required', expectedOn: 'past' }, lines: [{ count: 'required', price: 'invalid' }, {}, { name: 'required', unit: 'required' }, { good: 'invalid' }], order: null },
    });
    expect(await saveOrder(shop.owner, null, orderOf(shop, supplier, []))).toMatchObject({ problems: { order: 'empty' } });
    expect(await saveOrder(shop.owner, null, orderOf(shop, supplier, [line('other', '100000', { name: 'x', price: '900000', content: '' })]))).toMatchObject({ problems: { order: 'tooMuch' } });
  });

  it('is changed until something of it came: sent before, it is a draft again', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2')]);
    expect(await orderForm(shop.owner, { number })).toMatchObject({ number, sent: true, supplierId: supplier, lines: [{ good: `cloth:${cloth}`, count: '2', content: '25', price: '400' }] });
    expect(await saveOrder(shop.owner, number, orderOf(shop, supplier, [line(`cloth:${cloth}`, '3')]))).toEqual({ ok: true, number });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'draft', sentAt: null, askedOn: null, lines: [{ count: 3 }] });
    await markSent(shop.owner, number);
    await receive(shop, number, goods((await pageOf(shop, number)).lines[0]?.id ?? '', '25'));
    expect(await saveOrder(shop.owner, number, orderOf(shop, supplier, [line(`cloth:${cloth}`, '9')]))).toEqual({ ok: false, reason: 'received' });
    expect(await orderForm(shop.owner, { number })).toBeNull();
  });

  it('is cancelled, ended or opened again, and says another day', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2')]);
    expect(await setExpected(shop.cutter, number, addDays(TODAY, 9))).toEqual({ ok: true });
    expect(await pageOf(shop, number)).toMatchObject({ expectedOn: addDays(TODAY, 9), askedOn: addDays(TODAY, 3) });
    expect(await setExpected(shop.cutter, number, addDays(TODAY, -1))).toEqual({ ok: false, reason: 'past' });
    expect(await endOrder(shop.owner, number)).toEqual({ ok: true });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'cancelled', lines: [{ toCome: 0 }] });
    expect(await orderPage(shop.cutter, number)).toBeNull();
    expect(await receiveGoods(shop.owner, number, delivery({}))).toEqual({ ok: false, reason: 'over' });
    expect(await reopenOrder(shop.owner, number)).toEqual({ ok: true });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'draft' });
    // Part of it came, and the rest won't.
    await markSent(shop.owner, number);
    await receive(shop, number, goods((await pageOf(shop, number)).lines[0]?.id ?? '', '25'));
    expect(await endOrder(shop.owner, number)).toEqual({ ok: true });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'done', cutShort: true, lines: [{ kept: 1, toCome: 0 }] });
    expect(await reopenOrder(shop.owner, number)).toEqual({ ok: true });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'part', lines: [{ kept: 1, toCome: 1 }] });
  });

  it('is saved once, however often the button is pressed', async () => {
    const once = send();
    const first = await saveOrder(shop.owner, null, orderOf(shop, supplier, [line(`cloth:${cloth}`, '7')]), once);
    expect(await saveOrder(shop.owner, null, orderOf(shop, supplier, [line(`cloth:${cloth}`, '7')]), once)).toEqual(first);
    expect(await saveOrder(shop.owner, null, orderOf(shop, supplier, [line(`cloth:${cloth}`, '8')]), { ...once, print: 'b' })).toEqual({ ok: false, reason: 'savedBefore', saved: first });
  });
});

describe('goods that come', () => {
  let shop: Shop;
  let supplier: string;
  let cloth: string;
  let buttons: string;
  beforeAll(async () => {
    shop = await newShop('buy-goods');
    supplier = await newSupplier(shop);
    cloth = await newCloth(shop);
    const supply = await saveSupply(shop.owner, null, { nameAr: 'أزرار صدف', nameEn: '', unit: 'piece', perThobe: '', min: '100', active: true, first: '' } as never);
    if (!supply.ok) throw new Error(JSON.stringify(supply));
    buttons = supply.id;
  });

  it('go into the stock roll by roll with their lots, the packs by what each holds, and the order is over once all came', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '3'), line(`supply:${buttons}`, '2', { unit: 'pack', content: '144', price: '36' })]);
    const [rolls, packs] = (await pageOf(shop, number)).lines;
    expect(await receivePage(shop.cutter, number)).toMatchObject({ exchange: false, ahead: null, lines: [{ asks: 'rolls', kept: true, toCome: 3, content: 2_500 }, { asks: 'content', kept: true, counted: 'piece', toCome: 2, content: 144_000 }] });
    // The cutter opens the parcel, and types what is on the labels.
    await receive(shop, number, goods(rolls?.id ?? '', '25 jp-2611', '24.6 jp-2611'), { theirNumber: 'nw-55' }, shop.cutter);
    expect(await pageOf(shop, number)).toMatchObject({ state: 'part', lines: [{ kept: 2, toCome: 1 }, { kept: 0, toCome: 2 }], deliveries: [{ theirNumber: 'NW-55', bill: null, undoable: true, came: [{ lot: 'JP-2611', content: 2_500 }, { content: 2_460 }] }] });
    await receive(shop, number, { ...goods(rolls?.id ?? '', '25 jp-2612'), [packs?.id ?? '']: { count: '2', content: '144', rolls: [] } });
    const page = await pageOf(shop, number);
    expect(page).toMatchObject({ state: 'done', cutShort: false });
    expect(page.doneAt).not.toBeNull();
    const [first = 0] = await rollsOf(shop, number);
    expect(await rollPage(shop.owner, first)).toMatchObject({ lot: 'JP-2611', leftCm: 2_500, price: 40_000 });
    expect((await supplyList(shop.owner)).find((s) => s.id === buttons)?.leftQty).toBe(288_000);
  });

  it('are asked for again when something isn’t right, and nothing is taken in', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '3'), line(`supply:${buttons}`, '2', { unit: 'pack', content: '', price: '' })]);
    const [rolls, packs] = (await pageOf(shop, number)).lines;
    const id = rolls?.id ?? '';
    const packsId = packs?.id ?? '';
    const bad = await receiveGoods(shop.owner, number, delivery({ ...goods(id, '25', 'x'), [packsId]: { count: '1', content: '', rolls: [] } }, { billTotal: '500' }));
    expect(bad).toEqual({ ok: false, reason: 'invalid', problems: { lines: { [packsId]: { content: 'required' } }, rolls: { [id]: [{}, { length: 'invalid' }] }, bill: { number: 'required' }, delivery: null } });
    expect(await receiveGoods(shop.owner, number, delivery({}))).toMatchObject({ problems: { delivery: 'empty' } });
    expect(await receiveGoods(shop.owner, number, delivery({ [id]: { count: '61', content: '', rolls: [] } }))).toMatchObject({ problems: { lines: { [id]: { count: 'tooMany' } } } });
    expect(await receiveGoods(shop.owner, number, delivery({ [packsId]: { count: '2', content: '900000', rolls: [] } }))).toMatchObject({ problems: { lines: { [packsId]: { content: 'invalid' } } } });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'sent', deliveries: [] });
    expect(await rollsOf(shop, number)).toEqual([]);
  });

  it('come with their invoice, recorded at once by the owner and never by the cutter', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2')]);
    const id = (await pageOf(shop, number)).lines[0]?.id ?? '';
    await receive(shop, number, goods(id, '25'), { theirNumber: 'NW-88417', billTotal: '460' }, shop.cutter);
    expect((await pageOf(shop, number)).bills).toEqual([]);
    await receive(shop, number, goods(id, '25'), { theirNumber: 'NW-88418', billTotal: '460' });
    const page = await pageOf(shop, number);
    expect(page.bills).toMatchObject([{ kind: 'invoice', number: 'NW-88418', total: 46_000, open: 46_000 }]);
    expect(page.deliveries[0]?.bill?.number).toBe('NW-88418');
    const invoice = await billPage(shop.owner, page.bills[0]?.id ?? '');
    expect(invoice).toMatchObject({ vat: 6_000, dueOn: addDays(TODAY, 30), gap: null, off: 0, goods: [{ order: number, lines: [{ count: 1, cm: 2_500 }] }] });
    // The same number again: it is the same paper.
    expect(await receiveGoods(shop.owner, number, delivery(goods(id, '25'), { theirNumber: 'nw-88418', billTotal: '460' }))).toMatchObject({ ok: false, reason: 'over' });
    const more = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
    expect(await receiveGoods(shop.owner, more, delivery(goods((await pageOf(shop, more)).lines[0]?.id ?? '', '25'), { theirNumber: 'nw-88418', billTotal: '460' }))).toMatchObject({ problems: { bill: { number: 'taken' } } });
    // The one the cutter received waits for its invoice, with the number that was on it.
    expect((await billList(shop.owner, null)).unbilled.filter((u) => u.order === number)).toMatchObject([{ theirNumber: 'NW-88417', value: 46_000 }]);
  });

  it('typed by mistake are taken back, unless something of them was cut or went back', async () => {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2')]);
    const id = (await pageOf(shop, number)).lines[0]?.id ?? '';
    const receipt = await receive(shop, number, goods(id, '25', '25'), { theirNumber: 'NW-90', billTotal: '920' });
    const [a = 0, b = 0] = await rollsOf(shop, number);
    expect(await undoGoods(shop.cutter, number, receipt)).toEqual({ ok: false, reason: 'billed' });
    expect(await undoGoods(shop.owner, number, receipt)).toEqual({ ok: true });
    expect(await undoGoods(shop.owner, number, receipt)).toEqual({ ok: true });
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([0, 0]);
    expect(await pageOf(shop, number)).toMatchObject({ state: 'sent', lines: [{ kept: 0, toCome: 2 }], deliveries: [{ undone: true, undoable: false, came: [{ roll: a }, { roll: b }] }], bills: [{ number: 'NW-90' }] });
    // Received again as it was, its invoice goes with it.
    const again = await receive(shop, number, goods(id, '25', '24'));
    expect((await pageOf(shop, number)).deliveries.find((d) => d.id === again)?.bill?.number).toBe('NW-90');
    const [c = 0] = await rollsOf(shop, number);
    expect(await writeOff(shop.owner, c, { reason: 'damaged', all: false, metres: '1', shown: 2_500 })).toMatchObject({ ok: true });
    expect(await undoGoods(shop.owner, number, again)).toEqual({ ok: false, reason: 'touched' });
    expect((await pageOf(shop, number)).deliveries.find((d) => d.id === again)?.undoable).toBe(false);
  });

  it('are received without the stock by their number alone, and stay out of it', async () => {
    const bare = await newShop('buy-goods-bare', { stock: false });
    const from = await newSupplier(bare);
    expect(await saveOrder(bare.owner, null, orderOf(bare, from, [line(`cloth:${cloth}`, '1')]))).toMatchObject({ problems: { lines: [{ good: 'invalid' }] } });
    const number = await order(bare, from, [line('other', '5', { name: 'علب هدايا', unit: 'piece', content: '', price: '12' })]);
    const page = await receivePage(bare.owner, number);
    expect(page).toMatchObject({ lines: [{ asks: null, kept: false }] });
    await receive(bare, number, { [page?.lines[0]?.id ?? '']: { count: '5', content: '', rolls: [] } }, { theirNumber: 'G-1', billTotal: '69' });
    expect(await pageOf(bare, number)).toMatchObject({ state: 'done', bills: [{ total: 6_900 }] });
    expect(await needList(bare.owner)).toBeNull();
  });
});

describe('goods that go back', () => {
  let shop: Shop;
  let supplier: string;
  let cloth: string;
  beforeAll(async () => {
    shop = await newShop('buy-back');
    supplier = await newSupplier(shop);
    cloth = await newCloth(shop);
  });

  /** Three rolls of 25 m at 460 with VAT each, with their invoice. */
  async function came(theirNumber: string): Promise<{ number: number; lineId: string; rolls: number[]; billId: string }> {
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '3')]);
    const lineId = (await pageOf(shop, number)).lines[0]?.id ?? '';
    await receive(shop, number, goods(lineId, '25', '25', '25'), { theirNumber, billTotal: '1380' });
    return { number, lineId, rolls: await rollsOf(shop, number), billId: (await pageOf(shop, number)).bills[0]?.id ?? '' };
  }

  it('for their value: out of the stock, and a credit note is asked for', async () => {
    const { number, lineId, rolls: [a = 0, b = 0], billId } = await came('B-1');
    expect(await writeOff(shop.owner, b, { reason: 'offcut', all: false, metres: '10', shown: 2_500 })).toMatchObject({ ok: true });
    expect(await returnPage(shop.owner, number, lineId)).toMatchObject({ kept: 3, rolls: [{ roll: a, leftCm: 2_500 }, { roll: b, leftCm: 1_500 }, {}] });
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(b)] }))).toEqual({ ok: true, count: 1 });
    expect(await leftOf(shop, b)).toBe(0);
    // Fifteen of its 25 metres went back: their part of its price.
    expect(await billPage(shop.owner, billId)).toMatchObject({ gap: 27_600, off: 27_600 });
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(b)] }))).toMatchObject({ problems: { rolls: 'gone' } });
    expect(await saveBill(shop.owner, null, bill(supplier, { kind: 'credit', number: 'CN-1', total: '276', creditsId: billId }))).toMatchObject({ ok: true });
    expect(await billPage(shop.owner, billId)).toMatchObject({ gap: null, off: 0, open: 110_400, lowered: [{ number: 'CN-1', total: 27_600 }] });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'done', lines: [{ kept: 2, toCome: 0 }], deliveries: [{ undoable: false, went: [{ kind: 'back', reason: 'flaw', roll: b, content: 1_500 }] }] });
  });

  it('for another one: the order waits for it, and it comes without an invoice', async () => {
    const { number, lineId, rolls: [a = 0], billId } = await came('B-2');
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a)], way: 'swap', reason: 'colour', expectedOn: addDays(TODAY, 5) }))).toEqual({ ok: true, count: 1 });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'part', expectedOn: addDays(TODAY, 5), lines: [{ kept: 2, toCome: 1 }] });
    expect(await receivePage(shop.cutter, number)).toMatchObject({ exchange: true });
    expect(await billPage(shop.owner, billId)).toMatchObject({ gap: null });
    await receive(shop, number, goods(lineId, '25'), { exchange: true }, shop.cutter);
    expect(await pageOf(shop, number)).toMatchObject({ state: 'done', deliveries: [{ noBill: true }, {}] });
    expect((await billList(shop.owner, null)).unbilled.filter((u) => u.order === number)).toEqual([]);
    expect(await billPage(shop.owner, billId)).toMatchObject({ gap: null, off: 0 });
  });

  it('stays for less: the invoice should be lower, and the roll cost less', async () => {
    const { number, lineId, rolls: [a = 0, b = 0], billId } = await came('B-3');
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a), String(b)], way: 'less', amount: '115' }))).toEqual({ ok: true, count: 0 });
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([2_500, 2_500]);
    expect(await billPage(shop.owner, billId)).toMatchObject({ gap: 11_500, off: 11_500 });
    expect(await rollPage(shop.owner, a)).toMatchObject({ price: 35_000 });
    // Its price is put right afterwards: the reduction stays in what the roll cost.
    expect(await setPrices(shop.owner, number, { [lineId]: '420' })).toMatchObject({ ok: true });
    expect(await rollPage(shop.owner, a)).toMatchObject({ price: 37_000 });
    const less = (await pageOf(shop, number)).deliveries[0]?.went.find((m) => m.roll === a);
    expect(less).toMatchObject({ kind: 'less', amount: 5_750 });
    // The cutter doesn't see that it was agreed.
    expect((await pageOf(shop, number, shop.cutter)).deliveries[0]?.went).toEqual([]);
    expect(await undoReturn(shop.owner, number, less?.id ?? '')).toEqual({ ok: true });
    expect(await rollPage(shop.owner, a)).toMatchObject({ price: 42_000 });
    expect(await billPage(shop.owner, billId)).toMatchObject({ off: 5_750 });
  });

  it('didn’t go back after all: it is in the stock again, and the order is as it was', async () => {
    const { number, lineId, rolls: [a = 0, b = 0] } = await came('B-4');
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a)], way: 'swap' }))).toMatchObject({ ok: true });
    const swap = (await pageOf(shop, number)).deliveries[0]?.went[0]?.id ?? '';
    expect(await undoReturn(shop.owner, number, swap)).toEqual({ ok: true });
    expect(await undoReturn(shop.owner, number, swap)).toEqual({ ok: false, reason: 'notFound' });
    expect(await leftOf(shop, a)).toBe(2_500);
    expect(await pageOf(shop, number)).toMatchObject({ state: 'done', lines: [{ kept: 3, toCome: 0 }], deliveries: [{ went: [] }] });
    // And that very roll can go back afterwards.
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a), String(b)] }))).toEqual({ ok: true, count: 2 });
  });

  it('asks again for what is missing or can’t be', async () => {
    const { number, lineId, rolls: [a = 0] } = await came('B-5');
    expect(await returnGoods(shop.owner, number, back(lineId, { reason: '', way: '' }))).toMatchObject({ problems: { reason: 'required', way: 'required', rolls: 'required' } });
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a)], way: 'less', amount: '9999' }))).toMatchObject({ problems: { amount: 'tooMany' } });
    expect(await returnGoods(shop.owner, number, back(lineId, { rolls: [String(a)], way: 'swap', expectedOn: addDays(TODAY, -1) }))).toMatchObject({ problems: { expectedOn: 'past' } });
    expect(await returnGoods(shop.owner, number, back(randomUUID()))).toEqual({ ok: false, reason: 'notFound' });
    expect(await pageOf(shop, number)).toMatchObject({ state: 'done', lines: [{ kept: 3 }] });
  });

  it('of what has no numbers goes by how many, from what came last', async () => {
    const number = await order(shop, supplier, [line('other', '6', { name: 'علب', unit: 'piece', content: '', price: '10' })]);
    const lineId = (await pageOf(shop, number)).lines[0]?.id ?? '';
    const some = (count: string) => ({ [lineId]: { count, content: '', rolls: [] } });
    await receive(shop, number, some('4'));
    await receive(shop, number, some('2'));
    expect(await returnGoods(shop.owner, number, back(lineId, { count: '7' }))).toMatchObject({ problems: { count: 'tooMany' } });
    expect(await returnGoods(shop.owner, number, back(lineId, { count: '3' }))).toEqual({ ok: true, count: 3 });
    expect(await pageOf(shop, number)).toMatchObject({ lines: [{ kept: 3 }], deliveries: [{ went: [{ count: -2 }] }, { went: [{ count: -1 }] }] });
  });
});

describe('what the shop owes', () => {
  let shop: Shop;
  let supplier: string;
  beforeAll(async () => {
    shop = await newShop('buy-bills');
    supplier = await newSupplier(shop);
  });
  const newBill = async (number: string, over: Partial<SaveBillInput> = {}) => {
    const saved = await saveBill(shop.owner, null, bill(supplier, { number, ...over }));
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    return saved.id;
  };

  it('is recorded from the paper, once, and put right or taken out', async () => {
    const id = await newBill('NW-1');
    expect(await billPage(shop.owner, id)).toMatchObject({ total: 115_000, vat: 15_000, open: 115_000, owed: 115_000, dueOn: addDays(TODAY, 30), goods: [], gap: null });
    expect(await saveBill(shop.owner, null, bill(supplier, { number: 'nw-1' }))).toEqual({ ok: false, reason: 'invalid', problems: { number: 'taken' }, other: id });
    expect(await saveBill(shop.owner, id, bill(supplier, { number: 'NW-1', total: '1,265', vat: '165', dueOn: addDays(TODAY, 10) }))).toEqual({ ok: true, id });
    expect(await billForm(shop.owner, { billId: id })).toMatchObject({ bill: { total: 126_500, vat: 16_500, dueOn: addDays(TODAY, 10) }, supplier: { vat: true, creditDays: 30 } });
    expect(await removeBill(shop.owner, id)).toEqual({ ok: true, supplierId: supplier });
    expect(await billPage(shop.owner, id)).toBeNull();
    expect((await supplierPage(shop.owner, supplier))?.owed).toBe(0);
    // Its number is free again.
    await removeBill(shop.owner, await newBill('NW-1'));
    for (const viewer of [shop.cutter, shop.reception]) await expect(billList(viewer, null)).rejects.toThrow(PermissionError);
  });

  it('is paid from a drawer that holds enough, and its close counts it', async () => {
    const id = await newBill('NW-2');
    const drawer = await cashDrawer(shop.owner, shop.branchId);
    const from = `drawer:${shop.branchId}`;
    // createShop() closed this drawer once and left 0 in it: whatever is there now can be paid out.
    expect(await paySupplier(shop.owner, supplier, pay({ amount: String(drawer.expected / 100 + 1), from, billId: id, ahead: true }))).toEqual({ ok: false, reason: 'notEnough', held: drawer.expected });
    await withTenant(shop.tenantId, (tx) => tx.drawerMove.create({ data: { branchId: shop.branchId, kind: 'supplier', amount: 50_000, nameAr: 'x', entityId: randomUUID(), staffId: shop.owner.staffId } }));
    const paid = await paySupplier(shop.owner, supplier, pay({ amount: '400', from, billId: id }));
    expect(paid).toEqual({ ok: true, amount: 40_000 });
    expect(await billPage(shop.owner, id)).toMatchObject({ open: 75_000, payments: [{ amount: 40_000, method: 'cash', on: TODAY, corrected: false }] });
    const after = await cashDrawer(shop.owner, shop.branchId);
    expect(after.expected).toBe(drawer.expected + 50_000 - 40_000);
    expect(after.moves.at(-1)).toMatchObject({ amount: -40_000, nameAr: 'مؤسسة نجد للأقمشة' });
    // It never was paid: the cash is in the drawer again.
    const payment = (await billPage(shop.owner, id))?.payments[0]?.id ?? '';
    expect(await undoPayment(shop.owner, payment)).toMatchObject({ ok: true, billId: id });
    expect(await undoPayment(shop.owner, payment)).toMatchObject({ ok: true });
    expect(await billPage(shop.owner, id)).toMatchObject({ open: 115_000 });
    expect((await cashDrawer(shop.owner, shop.branchId)).expected).toBe(drawer.expected + 50_000);
    const now = await cashDrawer(shop.owner, shop.branchId);
    if (!now.closedToday) expect(await closeDay(shop.owner, shop.branchId, { opening: null, counted: now.expected, kept: now.expected, reason: null, cash: now.cash })).toEqual({ ok: true, difference: 0 });
    await removeBill(shop.owner, id);
  });

  it('is never paid too much unless that is said, and what is paid ahead is used first', async () => {
    const id = await newBill('NW-3');
    expect(await paySupplier(shop.owner, supplier, pay({ amount: '1,200', billId: id }))).toEqual({ ok: false, reason: 'invalid', problems: { amount: 'tooMuch' }, most: 115_000 });
    expect(await paySupplier(shop.owner, supplier, pay({ amount: '1,200', billId: id, ahead: true, day: addDays(TODAY, -2) }))).toEqual({ ok: true, amount: 120_000 });
    expect(await supplierPage(shop.owner, supplier)).toMatchObject({ owed: 0, ahead: 5_000 });
    const next = await newBill('NW-4', { total: '230' });
    expect(await billPage(shop.owner, next)).toMatchObject({ open: 18_000, fromAccount: 5_000 });
    // The supplier gives money back: no more than was paid.
    expect(await paySupplier(shop.owner, supplier, pay({ amount: '5,000', back: true }))).toMatchObject({ reason: 'invalid', most: 120_000 });
    expect(await paySupplier(shop.owner, supplier, pay({ amount: '50', back: true }))).toEqual({ ok: true, amount: 5_000 });
    expect(await supplierPage(shop.owner, supplier)).toMatchObject({ owed: 23_000, statement: expect.arrayContaining([expect.objectContaining({ kind: 'gaveBack', amount: 5_000 })]) });
    expect(await undoPayment(shop.owner, randomUUID())).toEqual({ ok: false, reason: 'notFound' });
  });

  it('is what the VAT return needs: this quarter’s invoices with VAT, less the credit notes', async () => {
    const other = await newShop('buy-vat');
    const from = await newSupplier(other);
    const plain = await newSupplier(other, { nameAr: 'بلا ضريبة', vatNumber: '' });
    const save = (over: Partial<SaveBillInput>, who = from) => saveBill(other.owner, null, bill(who, over));
    expect(await save({ number: 'V-1', total: '1150' })).toMatchObject({ ok: true });
    expect(await save({ number: 'V-2', total: '115', kind: 'credit' })).toMatchObject({ ok: true });
    expect(await save({ number: '', total: '500', vat: '65' }, plain)).toMatchObject({ ok: true });
    const list = await billList(other.owner, null);
    expect(list.vat?.[0]?.figures).toEqual({ net: 90_000, vat: 13_500 });
    expect(await purchaseRecords(other.owner, addDays(TODAY, -5), TODAY)).toMatchObject([
      { number: 'V-1', net: 100_000, vat: 15_000, total: 115_000, vatNumber: '310000000000003' }, { number: 'V-2', kind: 'credit', net: -10_000, vat: -1_500, total: -11_500 }, { number: null, net: 50_000, vat: 0, vatNumber: null },
    ]);
    const unregistered = await newShop('buy-no-vat', { stock: false, vat: false });
    expect((await billList(unregistered.owner, null)).vat).toBeNull();
  });

  it('goes with its goods: one invoice for two deliveries, never one delivery on two invoices', async () => {
    const cloth = await newCloth(shop, { nameAr: 'قماش الفاتورة' });
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2')]);
    const lineId = (await pageOf(shop, number)).lines[0]?.id ?? '';
    const receipts = [await receive(shop, number, goods(lineId, '25')), await receive(shop, number, goods(lineId, '23.5'))];
    const form = await billForm(shop.owner, { supplierId: supplier });
    expect(form?.deliveries.map((d) => d.receiptId)).toEqual(receipts);
    const id = await newBill('NW-7', { receipts, total: '950' });
    // Thirty riyals more than the order's prices, and a roll a metre and a half short.
    expect(await billPage(shop.owner, id)).toMatchObject({ gap: 3_000, shortages: [{ cm: 150, worth: 2_760, order: number, lineId }], goods: [{ order: number }, { order: number }] });
    expect(await saveBill(shop.owner, null, bill(supplier, { number: 'NW-8', receipts: [receipts[0] ?? ''] }))).toMatchObject({ problems: { goods: 'changed' } });
    // Taken out, its deliveries wait for their invoice again.
    await removeBill(shop.owner, id);
    expect((await billForm(shop.owner, { supplierId: supplier }))?.deliveries).toHaveLength(2);
  });
});

describe('what to order', () => {
  let shop: Shop;
  let supplier: string;
  beforeAll(async () => {
    shop = await newShop('buy-need');
    supplier = await newSupplier(shop);
  });

  it('is what goes under the minimum once what is on its way has come, from who it was last bought from', async () => {
    const cloth = await newCloth(shop, { nameAr: 'قماش ينقص', minMetres: '40' });
    const named = await newCloth(shop, { nameAr: 'قماش باسم المورد', minMetres: '10', supplier: 'مؤسسة نجد للأقمشة' });
    const nobody = await newCloth(shop, { nameAr: 'قماش بلا مورد', minMetres: '10' });
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '1', { price: '452' })]);
    // 25 of the 40 metres are on their way.
    const groups = (await needList(shop.owner)) ?? [];
    const mine = groups.find((g) => g.supplier?.id === supplier);
    expect(mine?.rows.find((r) => r.id === cloth)).toMatchObject({ need: { reason: 'low', have: 2_500, quantity: 5_500, packs: 3 }, count: 3, unit: 'roll', pack: 2_500, estimate: 135_600 });
    expect(mine?.rows.find((r) => r.id === named)).toMatchObject({ count: 1, estimate: null });
    expect(mine?.estimate).toBe(155_940);
    expect(groups.at(-1)).toMatchObject({ supplier: null });
    expect(groups.at(-1)?.rows.map((r) => r.id)).toContain(nobody);
    // The cutter sees what is missing, and no estimate.
    expect(((await needList(shop.cutter)) ?? []).flatMap((g) => [g.estimate, ...g.rows.map((r) => r.estimate)]).every((x) => x === null)).toBe(true);
    // The new order starts with them, at the last price.
    expect(await orderForm(shop.owner, { supplierId: supplier, need: true })).toMatchObject({ supplierId: supplier, lines: expect.arrayContaining([{ good: `cloth:${cloth}`, name: '', unit: 'roll', count: '3', content: '25', price: '452' }]) });
    expect(await orderForm(shop.owner, { good: `cloth:${cloth}` })).toMatchObject({ supplierId: supplier, lines: [{ good: `cloth:${cloth}`, count: '3' }] });
    // The stock says nothing of its own while purchasing does.
    const alerts = await withTenant(shop.tenantId, (tx) => moduleAlerts(tx));
    expect(alerts.map((a) => a.key)).toContain('buyNeed');
    expect(alerts.map((a) => a.key)).not.toContain('stockLow');
    await endOrder(shop.owner, number);
    expect((((await needList(shop.owner)) ?? []).flatMap((g) => g.rows).find((r) => r.id === cloth))?.need.have).toBe(0);
  });

  it('counts a supply that ran out, minimum or not', async () => {
    const saved = await saveSupply(shop.owner, null, { nameAr: 'خيط أبيض', nameEn: '', unit: 'spool', perThobe: '', min: '', active: true, first: '' } as never);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const find = async () => ((await needList(shop.owner)) ?? []).flatMap((g) => g.rows).find((r) => r.id === saved.id);
    expect(await find()).toMatchObject({ need: { reason: 'none', have: 0, quantity: null }, count: null, estimate: null });
    expect(await addSupply(shop.owner, saved.id, '4')).toMatchObject({ ok: true });
    expect(await find()).toBeUndefined();
  });
});

describe('what the stock’s own pages say of it', () => {
  it('is how much is on its way of each cloth and supply, and which order a roll came with', async () => {
    const shop = await newShop('buy-coming');
    const supplier = await newSupplier(shop);
    const cloth = await newCloth(shop);
    const saved = await saveSupply(shop.owner, null, { nameAr: 'أزرار', nameEn: '', unit: 'piece', perThobe: '', min: '', active: true, first: '' } as never);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const buttons = line(`supply:${saved.id}`, '2', { unit: 'pack', content: '100', price: '40' });
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '2'), buttons]);
    await order(shop, supplier, [line(`cloth:${cloth}`, '9')], { sent: false }); // a draft: nobody was asked for it
    const coming = [{ number, expectedOn: addDays(TODAY, 3), quantity: 5_000, count: 2 }];
    const ofCloth = async (viewer: Viewer) => (await clothList(viewer)).cloths.find((c) => c.id === cloth)?.coming;
    const ofButtons = async (viewer: Viewer) => (await supplyList(viewer)).find((s) => s.id === saved.id)?.coming;
    // Whoever may see the stock sees it: how much and when, and nothing of what it costs.
    for (const viewer of [shop.owner, shop.cutter, shop.reception]) expect(await ofCloth(viewer)).toEqual(coming);
    expect(await ofButtons(shop.cutter)).toEqual([{ ...coming[0], quantity: 200_000 }]);
    expect(await clothPage(shop.reception, cloth)).toMatchObject({ coming });
    expect((await clothChoices(shop.cutter)).find((c) => c.id === cloth)?.coming).toEqual(coming);
    expect(await supplyFields(shop.owner, saved.id)).toMatchObject({ coming: [{ number, quantity: 200_000 }] });

    // One roll and a pack came: what is left of the order is still on its way, and the roll says where it is from.
    const lines = (await pageOf(shop, number)).lines;
    await receive(shop, number, { ...goods(lines[0]?.id ?? '', '25'), [lines[1]?.id ?? '']: { count: '1', content: '100', rolls: [] } });
    expect(await ofCloth(shop.owner)).toEqual([{ ...coming[0], quantity: 2_500, count: 1 }]);
    expect(await ofButtons(shop.owner)).toEqual([{ ...coming[0], quantity: 100_000, count: 1 }]);
    const [roll] = await rollsOf(shop, number);
    expect((await rollPage(shop.cutter, roll ?? 0))?.came).toEqual({ number, supplierAr: 'مؤسسة نجد للأقمشة', supplierEn: 'Najd Weave' });

    // While purchasing is off, the stock knows nothing of it.
    expect(await switchModule(shop.owner, 'buy', false)).toEqual({ ok: true });
    expect([await ofCloth(shop.owner), await ofButtons(shop.owner), (await rollPage(shop.owner, roll ?? 0))?.came]).toEqual([[], [], null]);
  });
});

describe('what the rest of Khayt hears of it', () => {
  it('tells the owner what waits, says who did what, and keeps the names out of the log', async () => {
    const shop = await newShop('buy-desk');
    const supplier = await newSupplier(shop, { creditDays: '0' });
    const cloth = await newCloth(shop);
    const late = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
    await asOwner((c) => c.query('UPDATE buy_orders SET expected_on = $2 WHERE tenant_id = $1 AND number = $3', [shop.tenantId, addDays(TODAY, -2), late]));
    const got = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
    await receive(shop, got, goods((await pageOf(shop, got)).lines[0]?.id ?? '', '25'));
    await saveBill(shop.owner, null, bill(supplier));
    expect(await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).toEqual(expect.arrayContaining([
      { key: 'buyLate', count: 1, href: '/purchasing' }, { key: 'buyDue', count: 1, href: '/purchasing?tab=bills' }, { key: 'buyBill', count: 1, href: '/purchasing?tab=bills' },
    ]));
    const log = await activityLog(shop.owner, 'money', null);
    expect(log.entries.map((e) => e.action)).toEqual(expect.arrayContaining(['buy.supplier_added', 'buy.order_made', 'buy.order_sent', 'buy.goods_in', 'buy.bill_added']));
    expect(log.names.modules[supplier]).toEqual({ nameAr: 'مؤسسة نجد للأقمشة', nameEn: 'Najd Weave' });
    const typed = await asOwner((c) => c.query("SELECT coalesce(before::text, '') || coalesce(after::text, '') AS said FROM audit_logs WHERE tenant_id = $1 AND action LIKE 'buy.%'", [shop.tenantId]));
    expect(typed.rows.map((r: { said: string }) => r.said).join(' ')).not.toMatch(/أبو فهد|551234821|نجد/);
    const events = await withTenant(shop.tenantId, (tx) => tx.shopEvent.findMany({ where: { kind: 'bill.recorded' } }));
    expect(events).toHaveLength(1);
  });

  it('judges a supplier by its own orders, once there are enough', async () => {
    const shop = await newShop('buy-record');
    const supplier = await newSupplier(shop);
    const cloth = await newCloth(shop);
    for (let i = 0; i < 3; i += 1) {
      const number = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
      await receive(shop, number, goods((await pageOf(shop, number)).lines[0]?.id ?? '', i ? '25' : '23'));
    }
    const page = await recordPage(shop.owner);
    expect(page.suppliers.find((s) => s.id === supplier)?.record).toMatchObject({ judged: 3, onTime: 3, days: 0, rolls: 3, shortRolls: 1, flaws: 0, verdict: 'check' });
    const number = await order(shop, supplier, [line(`cloth:${cloth}`, '1')]);
    const lineId = (await pageOf(shop, number)).lines[0]?.id ?? '';
    await receive(shop, number, goods(lineId, '25'));
    await returnGoods(shop.owner, number, back(lineId, { rolls: (await rollsOf(shop, number)).map(String) }));
    const now = await recordPage(shop.owner);
    expect(now.suppliers.find((s) => s.id === supplier)?.record).toMatchObject({ judged: 4, flaws: 1, verdict: 'check' });
    expect(now.returns).toMatchObject([{ order: number, way: 'back', reason: 'flaw', count: 1, worth: 46_000 }]);
  });

  it('answers nobody while it is off, and keeps everything', async () => {
    const shop = await newShop('buy-off');
    const supplier = await newSupplier(shop);
    expect(await switchModule(shop.owner, 'buy', false)).toEqual({ ok: true });
    for (const work of [() => orderList(shop.owner, null), () => supplierPage(shop.owner, supplier), () => billList(shop.owner, null), () => needList(shop.owner), () => saveSupplier(shop.owner, null, SUPPLIER)]) await expect(work()).rejects.toThrow(ModuleOffError);
    expect((await activityLog(shop.owner, 'money', null)).names.modules[supplier]?.nameEn).toBe('Najd Weave');
    expect(await switchModule(shop.owner, 'buy', true)).toEqual({ ok: true });
    expect(await supplierPage(shop.owner, supplier)).toMatchObject({ nameEn: 'Najd Weave' });
  });
});
