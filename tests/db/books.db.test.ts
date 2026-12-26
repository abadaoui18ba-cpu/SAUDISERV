/**
 * The shop's accounts through their real services, as the app's database role (decisions 459 to 470): what each
 * part of Khayt's papers mean in the ledger, expenses, the money that changes places, the month's profit, the VAT
 * return, what customers owe, what each order earned, and a month closed. That the ledger and the rest of Khayt
 * say the same (a showroom's drawer, what is owed a supplier) is checked there.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, firstOf, lastOf, monthAfter, monthOf, quarterOf, riyadhDay, type Day } from '@/domain/calendar';
import type { Account } from '@/domain/ledger';
import { quarterKey, returnDue } from '@/domain/modules/books/vat';
import { drawerSource } from '@/domain/payout';
import { ROLES, type Role } from '@/domain/roles';
import { activityLog } from '@/server/activity';
import { saveDirectGarment } from '@/server/catalog';
import { cashDrawer, closeDay } from '@/server/drawer';
import { boxesView, moveForm, recordMove, removeMove, setRight } from '@/server/modules/books/boxes';
import { expenseForm, expensesView, recordExpense, removeExpense, stopAsking } from '@/server/modules/books/expenses';
import { closeMonth, entriesFile, filesView, reopenMonth, type EntryWords } from '@/server/modules/books/files';
import { monthView } from '@/server/modules/books/month';
import { ordersView, saveFigures } from '@/server/modules/books/orders';
import { noteReminder, owedView } from '@/server/modules/books/owed';
import { priceStart } from '@/server/modules/books/price';
import { shopWays } from '@/server/modules/books/shop';
import { vatView } from '@/server/modules/books/vat';
import { removeBill, saveBill } from '@/server/modules/buy/bills';
import { paySupplier, undoPayment } from '@/server/modules/buy/payments';
import { receiveGoods, undoGoods } from '@/server/modules/buy/goods';
import { markSent, orderPage, saveOrder, setPrices } from '@/server/modules/buy/orders';
import { saveSupplier, supplierPage } from '@/server/modules/buy/suppliers';
import { emit } from '@/server/modules/events';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { changeRoll, saveCloth, takeRollsIn, writeOff } from '@/server/modules/stock/cloths';
import { recordCut } from '@/server/modules/stock/cuts';
import { giveAdvance } from '@/server/modules/team/advances';
import { savePerson } from '@/server/modules/team/files';
import { approveMonth, payMonth, payWages, undoMonth } from '@/server/modules/team/pay';
import { cancelOrder, createOrder, getOrder, type NewOrderInput } from '@/server/orders';
import { handOver, recordPayment } from '@/server/payments';
import { PermissionError, type Viewer } from '@/server/permissions';
import { withTenant } from '@/server/tenant';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

const NOW = new Date(), TODAY = riyadhDay(NOW), MONTH = monthOf(TODAY), LAST = monthAfter(MONTH, -1);
const ABAYA = 46_000, MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
const send = (print = 'a') => ({ key: randomUUID(), print });

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  abaya: string;
}

/** A shop with the accounts on, and its abaya at 460 riyals. createShop() leaves an order of 280 with its invoice, 140 of it paid in cash, and a supplier's invoice of 10 paid from the drawer. */
async function newShop(label: string, { vat = true, modules = [] as ('stock' | 'buy' | 'team')[] } = {}): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  await asOwner((c) => c.query('UPDATE tenants SET vat_number = $2, no_vat = $3 WHERE id = $1', [shop.tenantId, vat ? '300000000000003' : null, !vat]));
  await withTenant(shop.tenantId, async (tx) => {
    await tx.branch.updateMany({ data: { address: 'طريق العليا، الرياض 12211' } });
    // What purchasing says itself when somebody records an invoice, and pays it.
    for (const b of await tx.buyBill.findMany({ select: { id: true } })) await emit(tx, 'bill.recorded', b.id, NOW);
    for (const p of await tx.buyPayment.findMany({ select: { id: true } })) await emit(tx, 'supplier.paid', p.id, NOW);
  });
  for (const m of [...modules, 'books' as const]) expect(await switchModule(owner, m, true)).toEqual({ ok: true });
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '460', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  return { ...shop, owner, reception: await viewer('reception'), abaya: garment.id };
}

/** An abaya for a new customer. */
async function take(shop: Shop, over: { deposit?: { amount: number; method: string } | null; branchId?: string; quantity?: number } = {}) {
  const person = await withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({ data: { name: 'سعد الدوسري', nameKey: 'سعد الدوسري', mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: shop.branchId } });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'سعد الدوسري', relation: 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', ...MM } });
    return { customerId: customer.id, profileId: profile.id };
  });
  const quantity = over.quantity ?? 1;
  const input: NewOrderInput = {
    ...person, branchId: over.branchId ?? shop.branchId, source: { kind: 'garment', garmentTypeId: shop.abaya, addOnIds: [] }, quantity, rush: false, note: null, promisedOn: addDays(TODAY, 7), shownTotal: ABAYA * quantity,
    deposit: over.deposit === undefined ? { amount: 20_000, method: 'mada' } : over.deposit, fitting: null, delivery: null,
  };
  const result = await createOrder(shop.reception, input);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  const view = await getOrder(shop.owner, String(result.number));
  if (!view) throw new Error('order not found');
  return { id: result.id, number: result.number, itemId: view.items[0]?.id ?? '', code: view.pickupCode };
}

/** Handed over with what is left to pay still owed. */
async function deliver(shop: Shop, order: { id: string; code: string }, daysAgo = 0) {
  await withTenant(shop.tenantId, async (tx) => {
    await tx.order.update({ where: { id: order.id }, data: { stage: 'ready' } });
    await tx.orderItem.updateMany({ where: { orderId: order.id }, data: { stage: 'ready' } });
  });
  expect(await handOver(shop.owner, order.id, { code: order.code, paid: null, method: null, owe: true })).toMatchObject({ ok: true });
  if (daysAgo) await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: order.id }, data: { deliveredAt: new Date(NOW.getTime() - daysAgo * 86_400_000) } }));
}

/** What an account stands at, as the accounts' pages have it. */
async function stands(shop: Shop, account: Account, branchId?: string | null): Promise<number> {
  return withTenant(shop.tenantId, async (tx) => (await tx.booksLine.aggregate({ where: { account, ...(branchId !== undefined && { branchId }) }, _sum: { amount: true } }))._sum.amount ?? 0);
}
const linesOf = (shop: Shop, source: string, sourceId?: string) =>
  withTenant(shop.tenantId, (tx) => tx.booksLine.findMany({ where: { source, ...(sourceId && { sourceId }) }, orderBy: [{ at: 'asc' }, { account: 'asc' }], select: { account: true, amount: true, base: true, branchId: true, day: true, ref: true, nameAr: true } }));

const EXPENSE = { what: 'كهرباء المعرض', kind: 'power', amount: '230', invoice: true, from: 'bank_transfer', day: TODAY, branch: '', monthly: false };
async function spend(shop: Shop, over: Partial<typeof EXPENSE & { seriesOf: string; quarter: string }> = {}) {
  const result = await recordExpense(shop.owner, { ...EXPENSE, ...over });
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.id;
}

describe('who opens the accounts', () => {
  it('is the owner alone, where the section works', async () => {
    const shop = await newShop('B1'), id = await spend(shop);
    const doors: ((v: Viewer) => Promise<unknown>)[] = [
      (v) => monthView(v, null), (v) => expensesView(v, null), (v) => expenseForm(v, null), (v) => recordExpense(v, EXPENSE), (v) => removeExpense(v, id), (v) => stopAsking(v, id), (v) => ordersView(v, null), (v) => saveFigures(v, { cloth: '', work: '' }), (v) => owedView(v),
      (v) => noteReminder(v, shop.orderId), (v) => vatView(v, null), (v) => boxesView(v), (v) => moveForm(v), (v) => recordMove(v, { kind: 'took', amount: '1', box: 'cash', day: TODAY }), (v) => removeMove(v, id), (v) => setRight(v, { bank: '1', cash: '', why: '' }),
      (v) => priceStart(v), (v) => filesView(v, null), (v) => entriesFile(v, MONTH, WORDS), (v) => closeMonth(v, LAST), (v) => reopenMonth(v), (v) => shopWays(v),
    ];
    for (const role of ROLES.filter((r) => r !== 'owner')) for (const [i, door] of doors.entries()) await expect(door({ ...shop.owner, role }), `${role} ${i}`).rejects.toThrow(PermissionError);
    expect(await switchModule(shop.owner, 'books', false)).toEqual({ ok: true });
    for (const [i, door] of doors.slice(0, -1).entries()) await expect(door(shop.owner), String(i)).rejects.toThrow(ModuleOffError);
    // Nothing is lost while it is off, and what happened meanwhile is there when it is on again.
    const order = await take(shop);
    expect(await switchModule(shop.owner, 'books', true)).toEqual({ ok: true });
    expect((await expensesView(shop.owner, null)).rows).toMatchObject([{ id }]);
    expect(await linesOf(shop, 'payment')).toContainEqual(expect.objectContaining({ account: 'bank', amount: 20_000, ref: `A-${order.number}` }));
  });

  it('never reaches another shop', async () => {
    const [mine, theirs] = [await newShop('B2'), await newShop('B3')], id = await spend(theirs);
    expect(await removeExpense(mine.owner, id)).toEqual({ ok: false });
    expect(await stopAsking(mine.owner, id)).toBe(false);
    expect((await expenseForm(mine.owner, id)).start).toEqual({});
    expect(await noteReminder(mine.owner, theirs.orderId)).toBe(false);
    expect((await expensesView(mine.owner, null)).rows).toEqual([]);
  });
});

describe('the ledger', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('B4'); });

  it('has the sales by their invoices, the VAT apart, and a cancelled order taken back by its credit note', async () => {
    const order = await take(shop, { deposit: { amount: 10_000, method: 'cash' } });
    await monthView(shop.owner, null);
    const invoice = await withTenant(shop.tenantId, (tx) => tx.invoice.findFirstOrThrow({ where: { orderId: order.id }, select: { id: true, number: true } }));
    expect(await linesOf(shop, 'invoice', invoice.id)).toMatchObject([
      { account: 'customers', amount: 46_000, branchId: null, ref: `INV-${invoice.number}` }, { account: 'sales', amount: -40_000, branchId: shop.branchId, base: 0 }, { account: 'vatOut', amount: -6_000, base: -40_000 },
    ]);
    expect(await cancelOrder(shop.owner, order.id, { reason: 'غيّر رأيه', refund: { amount: 10_000, method: 'cash' } })).toMatchObject({ ok: true });
    const view = await monthView(shop.owner, null);
    // What createShop() sold is what stays: 280 with VAT.
    expect(view.figures).toMatchObject({ sales: 24_348 });
    expect(view).toMatchObject({ pieces: 1, uninvoiced: 0, ways: { vat: true, team: false, buy: false, stock: false, retail: false } });
    expect(await stands(shop, 'customers')).toBe(14_000);
    expect(await stands(shop, 'vatOut')).toBe(-3_652);
    // Read again, nothing is written twice.
    const count = () => withTenant(shop.tenantId, (tx) => tx.booksLine.count()), before = await count();
    await Promise.all([monthView(shop.owner, null), expensesView(shop.owner, null), owedView(shop.owner)]);
    expect(await count()).toBe(before);
  });

  it('holds in each drawer what the drawer says it holds, whatever moved it', async () => {
    const other = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض ثانٍ', kind: 'showroom', address: 'الدمام' } }))).id;
    const drawer = async (branchId: string) => {
      const d = (await boxesView(shop.owner)).drawers.find((x) => x.id === branchId);
      expect(await stands(shop, 'cash', branchId), 'the ledger and the drawer').toBe(d?.held ?? null);
      return d?.held;
    };
    expect(await drawer(shop.branchId)).toBe(0);
    await take(shop, { deposit: { amount: 30_000, method: 'cash' } });
    const id = await spend(shop, { amount: '50', from: drawerSource(shop.branchId), kind: 'fix', what: 'صيانة' });
    expect(await drawer(shop.branchId)).toBe(25_000);
    expect(await recordMove(shop.owner, { kind: 'deposit', amount: '100', box: drawerSource(shop.branchId), day: '' })).toMatchObject({ ok: true });
    expect(await removeExpense(shop.owner, id)).toMatchObject({ ok: true });
    expect(await drawer(shop.branchId)).toBe(20_000);
    // The second showroom's first close: what was in its drawer before was the owner's, and what the count is short of is the drawers'.
    await take(shop, { deposit: { amount: 15_000, method: 'cash' }, branchId: other });
    const now = await cashDrawer(shop.owner, other);
    expect(await closeDay(shop.owner, other, { opening: 20_000, cash: now.cash, counted: 34_500, kept: 10_000, reason: 'ناقص' })).toMatchObject({ ok: true });
    expect(await drawer(other)).toBe(10_000);
    expect(await linesOf(shop, 'close')).toMatchObject(expect.arrayContaining([{ account: 'owner', amount: -20_000 }, { account: 'till', amount: 500, branchId: other }, { account: 'cash', amount: 24_500, branchId: null }].map((l) => expect.objectContaining(l) as unknown)));
    expect((await monthView(shop.owner, null)).figures.losses).toBe(500);
  });

  it('is only ever added to, a whole entry at a time, whoever writes in it', async () => {
    const line = { source: 'move', sourceId: randomUUID(), day: new Date(`${TODAY}T00:00:00Z`), amount: 100 };
    await expect(withTenant(shop.tenantId, (tx) => tx.booksLine.createMany({ data: [{ ...line, account: 'bank' }, { ...line, account: 'owner', amount: -99 }] }))).rejects.toThrow(/does not balance/);
    await expect(withTenant(shop.tenantId, (tx) => tx.booksLine.create({ data: { ...line, account: 'bank' } }))).rejects.toThrow(/does not balance/);
    await expect(withTenant(shop.tenantId, (tx) => tx.booksLine.createMany({ data: [{ ...line, account: 'gold' }, { ...line, account: 'owner', amount: -100 }] }))).rejects.toThrow(/books_lines_check/);
    for (const sql of ['UPDATE books_lines SET amount = 1', 'DELETE FROM books_lines', 'DELETE FROM books_expenses', 'DELETE FROM books_moves', 'DELETE FROM books_closes', 'UPDATE books_reminders SET at = now()']) {
      await expect(asAppRole(async (c) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.tenant_id', $1, true)", [shop.tenantId]); await c.query(sql); }), sql).rejects.toThrow(/permission denied/);
    }
  });
});

describe('a shop that isn’t registered for VAT', () => {
  it('counts an order when it is taken, and takes it back when it is cancelled', async () => {
    const shop = await newShop('B5', { vat: false });
    // The invoice every test shop is made with counts all the same.
    const order = await take(shop, { quantity: 2 }), gone = await take(shop, { deposit: null });
    expect((await monthView(shop.owner, null)).figures.sales).toBe(24_348 + 92_000 + 46_000);
    expect(await cancelOrder(shop.owner, gone.id, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    const view = await monthView(shop.owner, null);
    expect(view).toMatchObject({ figures: { sales: 24_348 + 92_000 }, pieces: 3, ways: { vat: false } });
    expect(await linesOf(shop, 'order', order.id)).toMatchObject([{ account: 'customers', amount: 92_000, ref: `A-${order.number}` }, { account: 'sales', amount: -92_000, branchId: shop.branchId }]);
    expect(await linesOf(shop, 'order_off', gone.id)).toMatchObject([{ account: 'customers', amount: -46_000 }, { account: 'sales', amount: 46_000 }]);
    // It has no return to file, and claims no VAT back.
    expect(await vatView(shop.owner, null)).toBeNull();
    await spend(shop);
    expect(await stands(shop, 'vatIn')).toBe(0);
    expect(await stands(shop, 'power')).toBe(23_000);
    expect((await expenseForm(shop.owner, null)).kinds).not.toContain('vat');
  });
});

describe('expenses', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('B6'); });

  it('are a cost without the VAT they claim back, once, however often the button is pressed', async () => {
    const once = send(), first = await recordExpense(shop.owner, EXPENSE, once), again = await recordExpense(shop.owner, EXPENSE, once);
    expect(first).toMatchObject({ ok: true, amount: 23_000 });
    expect(again).toEqual(first);
    expect(await recordExpense(shop.owner, { ...EXPENSE, amount: '99' }, { ...once, print: 'b' })).toMatchObject({ ok: false, reason: 'savedBefore' });
    expect(await linesOf(shop, 'expense', first.ok ? first.id : '')).toMatchObject([{ account: 'bank', amount: -23_000, nameAr: EXPENSE.what }, { account: 'power', amount: 20_000 }, { account: 'vatIn', amount: 3_000, base: 20_000 }]);
    // Government fees carry no VAT, whatever was ticked; and Arabic digits are read.
    await spend(shop, { what: 'تجديد إقامة', kind: 'gov', amount: '٦٥٠' });
    const view = await expensesView(shop.owner, null);
    expect(view).toMatchObject({ total: 88_000, vat: 3_000, noInvoice: 0, registered: true, closed: false });
    expect(view.rows).toHaveLength(2);
    expect((await monthView(shop.owner, null)).costs).toEqual([{ key: 'gov', amount: 65_000 }, { key: 'power', amount: 20_000 }]);
  });

  it('say what is wrong with what was typed, and write nothing', async () => {
    const lines = await linesOf(shop, 'expense');
    expect(await recordExpense(shop.owner, { ...EXPENSE, what: ' ', kind: 'gold', amount: '0', from: '', day: '' })).toEqual({ ok: false, reason: 'invalid', problems: { what: 'required', kind: 'required', amount: 'invalid', from: 'required', day: 'required' } });
    expect(await recordExpense(shop.owner, { ...EXPENSE, day: addDays(TODAY, 1) })).toMatchObject({ ok: false, problems: { day: 'future' } });
    expect(await recordExpense(shop.owner, { ...EXPENSE, branch: randomUUID() })).toMatchObject({ ok: false, problems: { branch: 'gone' } });
    expect(await recordExpense(shop.owner, { ...EXPENSE, from: drawerSource(randomUUID()) })).toMatchObject({ ok: false, problems: { from: 'gone' } });
    expect(await recordExpense(shop.owner, { ...EXPENSE, from: drawerSource(shop.branchId), amount: '5' })).toEqual({ ok: false, reason: 'notEnough', held: 0 });
    expect(await linesOf(shop, 'expense')).toEqual(lines);
  });

  it('taken back leave nothing behind, and pressed twice are taken back once', async () => {
    await take(shop, { deposit: { amount: 9_000, method: 'cash' } });
    const id = await spend(shop, { from: drawerSource(shop.branchId), amount: '46', kind: 'fix', branch: shop.branchId });
    expect((await cashDrawer(shop.owner, shop.branchId)).moves).toMatchObject([{ kind: 'expense', amount: -4_600, correction: false }]);
    expect(await Promise.all([removeExpense(shop.owner, id), removeExpense(shop.owner, id)])).toEqual([{ ok: true, month: MONTH }, { ok: true, month: MONTH }]);
    const lines = await linesOf(shop, 'expense', id);
    expect(lines).toHaveLength(6);
    for (const account of ['fix', 'vatIn', 'cash']) expect(lines.filter((l) => l.account === account).reduce((s, l) => s + l.amount, 0), account).toBe(0);
    expect((await expensesView(shop.owner, null)).rows.some((r) => r.id === id)).toBe(false);
  });

  it('that come every month are asked about until this month’s is recorded', async () => {
    const rent = await spend(shop, { what: 'إيجار المعرض', kind: 'rent', amount: '11,500', monthly: true, day: firstOf(LAST) });
    expect((await expensesView(shop.owner, null)).again).toEqual([{ id: rent, what: 'إيجار المعرض', kind: 'rent', amount: 1_150_000, last: firstOf(LAST) }]);
    expect((await expensesView(shop.owner, LAST)).again).toEqual([]);
    expect(await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).toContainEqual({ key: 'booksAgain', count: 1, href: '/accounts?tab=expenses' });
    const { start } = await expenseForm(shop.owner, rent);
    expect(start).toMatchObject({ what: 'إيجار المعرض', kind: 'rent', amount: '11500', invoice: true, from: 'bank_transfer', monthly: true, seriesOf: rent });
    const now = await spend(shop, { what: 'إيجار المعرض', kind: 'rent', amount: '12,000', monthly: true, seriesOf: rent });
    expect((await expensesView(shop.owner, null)).again).toEqual([]);
    // Taken back, it is asked about again; and somebody can say that it comes no more.
    expect(await removeExpense(shop.owner, now)).toMatchObject({ ok: true });
    expect((await expensesView(shop.owner, null)).again).toMatchObject([{ id: rent }]);
    expect(await stopAsking(shop.owner, rent)).toBe(true);
    expect((await expensesView(shop.owner, null)).again).toEqual([]);
  });
});

describe('the other sections’ papers', () => {
  it('say what is owed a supplier as purchasing does, and buy cloth that costs when it is cut', async () => {
    const shop = await newShop('B7', { modules: ['stock', 'buy'] });
    const saved = await saveSupplier(shop.owner, null, { nameAr: 'مؤسسة نجد', nameEn: 'Najd', person: '', mobile: '', place: '', sells: '', vatNumber: '310000000000003', iban: '', creditDays: '30', language: 'ar', notes: '', active: true, opening: '3,000' });
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const owes = async () => { await monthView(shop.owner, null); const owed = (await supplierPage(shop.owner, saved.id))?.owed; expect(await stands(shop, 'suppliers')).toBe(-(owed ?? 0)); return owed; };
    expect(await owes()).toBe(300_000);
    expect(await stands(shop, 'owner')).toBe(300_000);
    const bill = await saveBill(shop.owner, null, { kind: 'invoice', supplierId: saved.id, number: 'NW-1', day: TODAY, dueOn: '', total: '1,150', vat: '', note: '', receipts: [], order: '', creditsId: '' });
    if (!bill.ok) throw new Error(JSON.stringify(bill));
    expect(await owes()).toBe(415_000);
    // Cloth waits in the stock: it is no cost yet. The needles that createShop() bought in January were, when they came.
    expect(await stands(shop, 'stock')).toBe(100_000);
    expect((await monthView(shop.owner, null)).figures.cloth).toBe(0);
    expect((await monthView(shop.owner, '2026-01')).figures.cloth).toBe(1_000);
    const paid = await paySupplier(shop.owner, saved.id, { amount: '500', from: 'bank_transfer', day: TODAY, note: '', ahead: false, billId: bill.id, back: false });
    if (!paid.ok) throw new Error(JSON.stringify(paid));
    expect(await owes()).toBe(365_000);
    const payment = await withTenant(shop.tenantId, (tx) => tx.buyPayment.findFirstOrThrow({ where: { billId: bill.id }, select: { id: true } }));
    expect(await undoPayment(shop.owner, payment.id)).toMatchObject({ ok: true });
    expect(await owes()).toBe(415_000);
    expect(await removeBill(shop.owner, bill.id)).toMatchObject({ ok: true });
    expect(await owes()).toBe(300_000);
    expect(await stands(shop, 'vatIn')).toBe(0);
    expect((await monthView(shop.owner, null)).suppliers).toEqual({ owed: 300_000, late: 0 });
  });

  it('count the cloth in the month it is cut, and what was written off as a loss', async () => {
    const shop = await newShop('B8', { modules: ['stock'] });
    const cloth = await saveCloth(shop.owner, null, { nameAr: 'توراي أبيض', nameEn: 'Toray white', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '25', minMetres: '', active: true });
    if (!cloth.ok) throw new Error(JSON.stringify(cloth));
    const rolls = await takeRollsIn(shop.owner, cloth.id, 'm', [{ length: '20', lot: '', price: '400' }, { length: '10', lot: '', price: '' }]);
    if (!rolls.ok) throw new Error(JSON.stringify(rolls));
    const [priced = 0, plain = 0] = rolls.numbers, a = await take(shop), b = await take(shop);
    expect(await recordCut(shop.owner, a.itemId, [{ number: priced, cm: 350 }])).toMatchObject({ ok: true });
    expect(await recordCut(shop.owner, b.itemId, [{ number: plain, cm: 300 }])).toMatchObject({ ok: true });
    expect(await writeOff(shop.owner, priced, { reason: 'damaged', all: false, metres: '1', shown: 1_650 })).toMatchObject({ ok: true });
    const view = await monthView(shop.owner, null);
    // 3.5 m of a roll of 20 m that cost 400; the other roll has no price yet.
    expect(view).toMatchObject({ figures: { cloth: 7_000, losses: 2_000 }, unpricedCm: 300 });
    expect((await priceStart(shop.owner)).cloths).toEqual([{ id: cloth.id, nameAr: 'توراي أبيض', nameEn: 'Toray white', metre: 2_000 }]);
    // What a roll cost was typed wrong, or not at all: what was lost of it follows, as what was cut does.
    expect(await writeOff(shop.owner, plain, { reason: 'offcut', all: false, metres: '1', shown: 700 })).toMatchObject({ ok: true });
    expect(await changeRoll(shop.owner, priced, { lot: '', price: '800' })).toEqual({ ok: true });
    expect(await changeRoll(shop.owner, plain, { lot: '', price: '300' })).toEqual({ ok: true });
    expect(await monthView(shop.owner, null)).toMatchObject({ figures: { cloth: 14_000 + 9_000, losses: 4_000 + 3_000 }, unpricedCm: 0 });
    expect(await changeRoll(shop.owner, priced, { lot: '', price: '400' })).toEqual({ ok: true });
    expect(await changeRoll(shop.owner, plain, { lot: '', price: '' })).toEqual({ ok: true });
    expect(await monthView(shop.owner, null)).toMatchObject({ figures: { cloth: 7_000, losses: 2_000 }, unpricedCm: 300 });
    // Each order's own cloth, once it is handed over; the one from a roll without a price isn't known.
    for (const o of [a, b]) await deliver(shop, o);
    expect(await saveFigures(shop.owner, { cloth: '', work: '35' })).toEqual({ ok: true });
    const orders = await ordersView(shop.owner, null);
    expect(orders).toMatchObject({ asks: { cloth: false, work: true }, sum: { net: 40_000, margin: 29_500, share: 74, known: 1 } });
    expect(orders.orders).toMatchObject([{ id: a.id, net: 40_000, cloth: 7_000, own: false, work: 3_500, margin: 29_500, share: 74 }, { id: b.id, cloth: null, margin: null, share: null }]);
  });

  it('count a month’s wages in that month, whenever they are paid', async () => {
    const shop = await newShop('B9', { modules: ['team'] });
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: 'سالم', role: 'tailor' } }));
    const file = { idNumber: '2412345678', iban: 'SA0380000000608010167519', joinedOn: '2020-01-01', leftOn: '', pay: 'month', basic: '3000', housing: '1000', other: '', rate: '', payFrom: '', insurance: 'foreign', attends: false, language: 'ar', leaveLeft: '' };
    expect(await savePerson(shop.owner, staff.id, file, {})).toEqual({ ok: true });
    expect(await giveAdvance(shop.owner, staff.id, { amount: '600', monthly: '200', agreed: false, from: 'bank_transfer', day: lastOf(LAST), askId: null })).toMatchObject({ ok: true });
    // Nobody agreed to this month's: they are worked out by the days gone.
    const now = await monthView(shop.owner, null), share = Number(TODAY.slice(8)) / Number(lastOf(MONTH).slice(8));
    expect(now).toMatchObject({ wagesWait: true });
    expect(Math.abs(now.figures.wages - (400_000 + 8_000) * share)).toBeLessThanOrEqual(2);
    expect(await approveMonth(shop.owner, LAST, (await payMonth(shop.owner, LAST))?.draft?.seen ?? '')).toMatchObject({ ok: true });
    const before = await monthView(shop.owner, LAST);
    // The foreigner's insurance is the shop's own: 2% of his wage and housing.
    expect(before).toMatchObject({ figures: { wages: 408_000 }, wagesWait: false, costs: [{ key: 'wages', amount: 408_000 }] });
    expect((await boxesView(shop.owner)).owes).toEqual({ suppliers: 0, wages: 380_000, insurance: 8_000 });
    const slips = (await payMonth(shop.owner, LAST))?.approved?.slips ?? [];
    expect(await payWages(shop.owner, (await payMonth(shop.owner, LAST))?.approved?.id ?? '', { slips: slips.map((s) => s.id), from: 'bank_transfer', day: TODAY })).toMatchObject({ ok: true });
    expect((await boxesView(shop.owner)).owes).toEqual({ suppliers: 0, wages: 0, insurance: 8_000 });
    expect(await stands(shop, 'advances')).toBe(40_000);
    // The insurance is paid: it costs nothing more, and is owed no more.
    await spend(shop, { what: 'التأمينات', kind: 'insurance', amount: '80', invoice: false });
    expect((await boxesView(shop.owner)).owes.insurance).toBe(0);
    expect((await monthView(shop.owner, null)).costs.some((c) => c.key === 'other')).toBe(false);
    expect((await undoMonth(shop.owner, (await payMonth(shop.owner, LAST))?.approved?.id ?? '')).ok).toBe(false);
  });
});

describe('a paper put right later', () => {
  const najd = { nameAr: 'مؤسسة نجد', nameEn: 'Najd', person: '', mobile: '', place: '', sells: '', vatNumber: '310000000000003', iban: '', creditDays: '30', language: 'ar', notes: '', active: true, opening: '' };
  const supplierOf = async (shop: Shop) => { const saved = await saveSupplier(shop.owner, null, najd); if (!saved.ok) throw new Error(JSON.stringify(saved)); return saved.id; };

  it('counts on the day it was put right to, in that month and that quarter', async () => {
    const shop = await newShop('B15', { modules: ['buy'] }), supplierId = await supplierOf(shop), before = quarterOf(TODAY, 1), current = quarterOf(TODAY);
    const typed = { kind: 'invoice', supplierId, number: 'NW-9', day: before.to, dueOn: '', total: '1,150', vat: '', note: '', receipts: [], order: '', creditsId: '' };
    const saved = await saveBill(shop.owner, null, typed);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const box7 = async (q: typeof before) => (await vatView(shop.owner, quarterKey(q)))?.figures.purchases;
    expect(await box7(before)).toEqual({ net: 100_000, vat: 15_000 });
    expect((await monthView(shop.owner, monthOf(before.to))).figures.cloth).toBe(100_000);
    expect(await saveBill(shop.owner, saved.id, { ...typed, day: TODAY })).toMatchObject({ ok: true });
    expect([await box7(before), await box7(current)]).toEqual([{ net: 0, vat: 0 }, { net: 100_000, vat: 15_000 }]);
    expect((await monthView(shop.owner, monthOf(before.to))).figures.cloth).toBe(0);
    expect((await monthView(shop.owner, null)).figures.cloth).toBe(100_000);
    // Dearer than it was typed, and taken out in the end: nothing of it is left on any day.
    expect(await saveBill(shop.owner, saved.id, { ...typed, day: TODAY, total: '2,300' })).toMatchObject({ ok: true });
    expect([await box7(before), await box7(current)]).toEqual([{ net: 0, vat: 0 }, { net: 200_000, vat: 30_000 }]);
    expect(await removeBill(shop.owner, saved.id)).toMatchObject({ ok: true });
    expect([await box7(before), await box7(current)]).toEqual([{ net: 0, vat: 0 }, { net: 0, vat: 0 }]);
  });

  it('is cloth, or thread that is used up, by what its goods turn out to be', async () => {
    const shop = await newShop('B16', { modules: ['stock', 'buy'] }), supplierId = await supplierOf(shop);
    const cloth = await saveCloth(shop.owner, null, { nameAr: 'توراي', nameEn: '', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '25', minMetres: '', active: true });
    if (!cloth.ok) throw new Error(JSON.stringify(cloth));
    const buy = async (lines: { good: string; name: string; unit: string; count: string; content: string; price: string }[]) => {
      const saved = await saveOrder(shop.owner, null, { supplierId, branchId: shop.branchId, expectedOn: addDays(TODAY, 3), note: '', lengths: 'm', lines });
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      expect(await markSent(shop.owner, saved.number)).toEqual({ ok: true });
      return { number: saved.number, lines: (await orderPage(shop.owner, saved.number))?.lines ?? [] };
    };
    const invoice = async (number: string, over: { order?: string } = {}) => {
      const saved = await saveBill(shop.owner, null, { kind: 'invoice', supplierId, number, day: TODAY, dueOn: '', total: '1,150', vat: '', note: '', receipts: [], order: '', creditsId: '', ...over });
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      return saved.id;
    };
    /** Of an invoice: what waits in the stock, and what is a cost already. */
    const parts = async (id: string) => {
      await monthView(shop.owner, null);
      const lines = await linesOf(shop, 'bill', id), of = (account: string) => lines.filter((l) => l.account === account).reduce((s, l) => s + l.amount, 0);
      return [of('stock'), of('cloth')];
    };
    // The invoice came before its goods: what it is for is what was ordered.
    const bags = { good: 'other', name: 'أكياس', unit: 'pack', count: '10', content: '', price: '25' }, roll = { good: `cloth:${cloth.id}`, name: '', unit: 'roll', count: '1', content: '25', price: '750' };
    const mixed = await buy([roll, bags]), id = await invoice('NW-1', { order: String(mixed.number) });
    expect(await parts(id)).toEqual([75_000, 25_000]);
    // Only the bags came, with it: it is theirs alone, until the cloth comes too.
    const came = await receiveGoods(shop.owner, mixed.number, { lengths: 'm', lines: { [mixed.lines[1]?.id ?? '']: { count: '10', content: '', rolls: [] } }, exchange: false, theirNumber: '', billDay: TODAY, billTotal: '' });
    if (!came.ok) throw new Error(JSON.stringify(came));
    expect(await parts(id)).toEqual([0, 100_000]);
    expect(await undoGoods(shop.owner, mixed.number, came.receiptId)).toEqual({ ok: true });
    expect(await parts(id)).toEqual([75_000, 25_000]);
    // Their price was wrong: a third of it is cloth.
    expect(await setPrices(shop.owner, mixed.number, { [mixed.lines[1]?.id ?? '']: '150' })).toMatchObject({ ok: true });
    expect(await parts(id)).toEqual([33_333, 66_667]);
    // An invoice that names nothing is for what this supplier is usually asked for.
    expect(await parts(await invoice('NW-2'))).toEqual([33_333, 66_667]);
  });
});

describe('where the money is', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('B10'); });

  it('isn’t known until the owner says what is there; the difference is theirs', async () => {
    await take(shop);
    const before = await boxesView(shop.owner);
    expect(before).toMatchObject({ bank: null, cash: null, ahead: null, moves: [] });
    expect(await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).toContainEqual({ key: 'booksStart', count: 0, href: '/accounts?tab=boxes' });
    expect(await setRight(shop.owner, { bank: '', cash: '', why: '' })).toEqual({ ok: false, reason: 'invalid', problems: { bank: 'required' } });
    expect(await setRight(shop.owner, { bank: '40,000', cash: '٠', why: '' }, send())).toEqual({ ok: true });
    const view = await boxesView(shop.owner);
    expect(view).toMatchObject({ bank: 4_000_000, cash: 0 });
    // 200 of it came by mada; the 130 that the close left outside the drawers aren't there any more.
    expect(await stands(shop, 'owner')).toBe(-(4_000_000 - 20_000) + 13_000);
    expect(view.ahead).toMatchObject({ start: 4_000_000 });
    expect((await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).some((a) => a.key === 'booksStart')).toBe(false);
  });

  it('moves between the drawer, the bank and the owner, and is no cost', async () => {
    const costs = (await monthView(shop.owner, null)).figures.costs;
    await take(shop, { deposit: { amount: 30_000, method: 'cash' } });
    const drawer = drawerSource(shop.branchId);
    expect(await recordMove(shop.owner, { kind: 'deposit', amount: '500', box: drawer, day: '' })).toEqual({ ok: false, reason: 'notEnough', held: 30_000 });
    expect(await recordMove(shop.owner, { kind: 'deposit', amount: '200', box: 'bank', day: TODAY })).toEqual({ ok: false, reason: 'invalid', problems: { box: 'required' } });
    const deposit = await recordMove(shop.owner, { kind: 'deposit', amount: '200', box: drawer, day: '' });
    expect(deposit).toMatchObject({ ok: true, amount: 20_000 });
    expect(await recordMove(shop.owner, { kind: 'withdraw', amount: '1000', box: '', day: TODAY })).toMatchObject({ ok: true });
    expect(await recordMove(shop.owner, { kind: 'took', amount: '300', box: 'cash', day: TODAY })).toMatchObject({ ok: true });
    expect(await recordMove(shop.owner, { kind: 'gave', amount: '50', box: drawer, day: '' })).toMatchObject({ ok: true });
    const view = await boxesView(shop.owner);
    expect(view).toMatchObject({ bank: 4_000_000 + 20_000 - 100_000, cash: 100_000 - 30_000 });
    expect(view.drawers).toMatchObject([{ held: 15_000 }]);
    expect(view.moves.map((m) => m.kind).sort()).toEqual(['deposit', 'gave', 'right', 'right', 'took', 'withdraw']);
    expect((await cashDrawer(shop.owner, shop.branchId)).moves).toMatchObject(expect.arrayContaining([expect.objectContaining({ kind: 'deposit', amount: -20_000 }), expect.objectContaining({ kind: 'owner', amount: 5_000 })]) as unknown as object);
    expect((await monthView(shop.owner, null)).figures.costs).toBe(costs);
    expect(await removeMove(shop.owner, deposit.ok ? deposit.id : '')).toBe(true);
    expect(await boxesView(shop.owner)).toMatchObject({ bank: 3_900_000, drawers: [{ held: 35_000 }] });
  });

  it('is put right with a reason, and a fee is a cost', async () => {
    expect(await setRight(shop.owner, { bank: '38,880', cash: '', why: '' })).toEqual({ ok: false, reason: 'invalid', problems: { why: 'required' } });
    expect(await setRight(shop.owner, { bank: '38,880', cash: '', why: 'fees' })).toEqual({ ok: true });
    expect((await monthView(shop.owner, null)).costs).toContainEqual({ key: 'fees', amount: 12_000 });
    // A mistake in what was typed goes back as it came.
    const [last] = (await boxesView(shop.owner)).moves;
    expect(last).toMatchObject({ kind: 'right', account: 'bank', amount: 3_888_000, why: 'fees' });
    expect(await removeMove(shop.owner, last?.id ?? '')).toBe(true);
    expect((await boxesView(shop.owner)).bank).toBe(3_900_000);
    expect((await monthView(shop.owner, null)).costs.some((c) => c.key === 'fees')).toBe(false);
  });
});

describe('the VAT return', () => {
  it('has the quarter’s sales and purchases, and is over once it is paid', async () => {
    const shop = await newShop('B11'), quarter = quarterOf(TODAY, 1), current = quarterOf(TODAY);
    // An invoice of the quarter before, and what was spent in it.
    await asOwner((c) => c.query('UPDATE invoices SET issued_at = $2 WHERE tenant_id = $1', [shop.tenantId, new Date(`${quarter.to}T09:00:00Z`)]));
    await spend(shop, { day: quarter.to });
    const view = await vatView(shop.owner, quarterKey(quarter));
    expect(view).toMatchObject({ quarter: { year: quarter.year, n: quarter.n }, due: returnDue(quarter), running: false, paid: null, uninvoiced: 0, closed: false });
    expect(view?.figures).toEqual({ sales: { net: 24_348, vat: 3_652 }, purchases: { net: 20_000, vat: 3_000 }, due: 652, bills: { net: 0, vat: 0 }, spent: { net: 20_000, vat: 3_000 } });
    expect(await vatView(shop.owner, quarterKey(current))).toMatchObject({ running: true, figures: { sales: { net: 0, vat: 0 }, due: 0 }, after: null });
    // It says which quarter it is for: that of the quarter before, paid late, leaves this one waiting.
    const tax = { what: 'ضريبة القيمة المضافة', kind: 'vat', amount: '6.52', invoice: false };
    expect(await recordExpense(shop.owner, { ...EXPENSE, ...tax })).toEqual({ ok: false, reason: 'invalid', problems: { quarter: 'required' } });
    expect(await recordExpense(shop.owner, { ...EXPENSE, ...tax, quarter: quarterKey(current) })).toEqual({ ok: false, reason: 'invalid', problems: { quarter: 'required' } });
    const late = await spend(shop, { ...tax, amount: '10', quarter: quarterKey(quarterOf(TODAY, 2)) });
    expect((await vatView(shop.owner, quarterKey(quarter)))?.paid).toBeNull();
    expect(await removeExpense(shop.owner, late)).toMatchObject({ ok: true });
    await spend(shop, { ...tax, quarter: quarterKey(quarter) });
    expect((await vatView(shop.owner, quarterKey(quarter)))?.paid).toEqual({ amount: 652, day: TODAY });
    expect(await stands(shop, 'vatPaid')).toBe(652);
    // It pays what was owed: it is no cost.
    expect((await monthView(shop.owner, null)).figures.costs).toBe(0);
  });
});

describe('what customers owe', () => {
  it('is what is left on orders they have, and a reminder says when it went', async () => {
    const shop = await newShop('B12'), old = await take(shop), fresh = await take(shop), waiting = await take(shop);
    await deliver(shop, old, 41);
    await deliver(shop, fresh);
    const view = await owedView(shop.owner);
    expect(view.orders).toMatchObject([{ id: old.id, balance: 26_000, days: 41, reminded: null }, { id: fresh.id, balance: 26_000, days: 0 }]);
    expect(view.orders.some((o) => o.id === waiting.id)).toBe(false);
    expect(view.orders[0]?.text).toContain(`A-${old.number}`);
    expect(view.orders[0]?.text).toMatch(/260/);
    expect(view.orders[0]?.url).toMatch(/^https:\/\/wa\.me\/9665\d{8}\?text=/);
    expect(await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).toContainEqual({ key: 'booksOwed', count: 1, href: '/accounts?tab=owed' });
    expect(await Promise.all([noteReminder(shop.owner, old.id), noteReminder(shop.owner, waiting.id)])).toEqual([true, false]);
    expect(await noteReminder(shop.owner, old.id)).toBe(true);
    expect((await owedView(shop.owner)).orders[0]?.reminded).toMatchObject({ times: 1 });
    expect((await monthView(shop.owner, null)).owed).toEqual({ amount: 52_000, orders: 2 });
    expect(await recordPayment(shop.owner, old.id, 26_000, 'bank_transfer')).toMatchObject({ ok: true });
    expect((await owedView(shop.owner)).orders.map((o) => o.id)).toEqual([fresh.id]);
  });
});

const WORDS: EntryWords = {
  head: { day: 'day', entry: 'entry', code: 'code', account: 'account', debit: 'debit', credit: 'credit', note: 'note', branch: 'branch' },
  account: (a, drawer) => (drawer ? `${a} (drawer)` : a), note: (r) => `${r.source} ${r.ref ?? ''}`.trim(), name: (n) => n.nameAr,
};

describe('a month', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('B13', { modules: ['stock'] }); });

  it('closes once it is over, with the cloth cut in it, and stays as it was given', async () => {
    const cloth = await saveCloth(shop.owner, null, { nameAr: 'توراي', nameEn: '', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '25', minMetres: '', active: true });
    const rolls = cloth.ok ? await takeRollsIn(shop.owner, cloth.id, 'm', [{ length: '20', lot: '', price: '400' }]) : null;
    if (!rolls?.ok) throw new Error('no roll');
    const [roll = 0] = rolls.numbers, order = await take(shop);
    expect(await recordCut(shop.owner, order.itemId, [{ number: roll, cm: 300 }])).toMatchObject({ ok: true });
    // It was cut in the middle of last month.
    await asOwner((c) => c.query("UPDATE stock_moves SET cut_at = $2 WHERE tenant_id = $1 AND kind = 'cut'", [shop.tenantId, new Date(`${LAST}-15T09:00:00Z`)]));
    const rent = await spend(shop, { what: 'إيجار', kind: 'rent', amount: '1,150', day: firstOf(LAST) });
    expect((await monthView(shop.owner, LAST)).figures).toMatchObject({ cloth: 6_000, running: 100_000, profit: -106_000 });
    expect(await closeMonth(shop.owner, MONTH)).toEqual({ ok: false, reason: 'notOver' });
    expect(await filesView(shop.owner, LAST)).toMatchObject({ month: LAST, closable: true, closed: false, closedTo: null, registered: true, buy: false });
    const closing = await Promise.all([closeMonth(shop.owner, LAST), closeMonth(shop.owner, LAST)]);
    expect(closing.map((c) => c.ok).sort()).toEqual([false, true]);
    expect(await linesOf(shop, 'used')).toMatchObject([{ account: 'cloth', amount: 6_000 }, { account: 'stock', amount: -6_000 }]);
    const given = await monthView(shop.owner, LAST);
    expect(given).toMatchObject({ closed: true, figures: { cloth: 6_000, profit: -106_000 } });

    // What is learned about it later is written today, and shows there.
    const thisMonth = (await monthView(shop.owner, null)).figures;
    await spend(shop, { what: 'كهرباء', kind: 'power', amount: '115', day: lastOf(LAST) });
    expect(await removeExpense(shop.owner, rent)).toMatchObject({ ok: true });
    expect((await monthView(shop.owner, LAST)).figures).toEqual(given.figures);
    expect((await monthView(shop.owner, null)).figures.running).toBe(thisMonth.running + 10_000 - 100_000);
    // And cloth whose cut in it was told late: 1 m more.
    await withTenant(shop.tenantId, async (tx) => {
      const { id } = await tx.stockRoll.findFirstOrThrow({ where: { number: roll }, select: { id: true } });
      await tx.stockMove.create({ data: { rollId: id, kind: 'cut', cm: -100, itemId: order.itemId, staffId: shop.owner.staffId, cutAt: new Date(`${LAST}-20T09:00:00Z`) } });
    });
    expect((await monthView(shop.owner, LAST)).figures).toEqual(given.figures);
    expect((await monthView(shop.owner, null)).figures.cloth).toBe(thisMonth.cloth + 2_000);
  });

  it('opens again, the last one closed first, and closes with what is known by then', async () => {
    expect(await reopenMonth(shop.owner)).toEqual({ ok: true, month: LAST });
    expect(await stands(shop, 'stock')).toBe(0);
    expect((await monthView(shop.owner, LAST)).figures.cloth).toBe(8_000);
    expect(await closeMonth(shop.owner, LAST)).toEqual({ ok: true, month: LAST });
    expect(await stands(shop, 'stock')).toBe(-8_000);
    expect((await monthView(shop.owner, LAST)).figures.cloth).toBe(8_000);
  });

  it('goes to the accountant as a file whose lines add up, without a customer’s name', async () => {
    const file = (await entriesFile(shop.owner, MONTH, WORDS)) ?? '';
    const rows = file.replace(/^\uFEFF/, '').trim().split('\r\n').map((r) => r.split(',')), [head, ...lines] = rows;
    expect(head).toEqual(['day', 'entry', 'code', 'account', 'debit', 'credit', 'note', 'branch']);
    expect(lines.length).toBeGreaterThan(6);
    const sums = new Map<string, number>();
    for (const [, entry = '', , , debit, credit] of lines) sums.set(entry, (sums.get(entry) ?? 0) + Math.round(Number(debit) * 100) - Math.round(Number(credit) * 100));
    expect([...sums.values()].every((s) => s === 0)).toBe(true);
    expect(file).not.toContain('سعد');
    expect(await entriesFile(shop.owner, '2026-13', WORDS)).toBeNull();
    const view = await filesView(shop.owner, MONTH);
    expect(view.entries).toBe(sums.size);
    expect(view.accounts.reduce((s, a) => s + a.balance, 0)).toBe(0);
    expect(view.accounts.reduce((s, a) => s + a.debit - a.credit, 0)).toBe(0);
  });

  it('is in the activity log, with nothing that was typed', async () => {
    const { entries } = await activityLog(shop.owner, 'money', null), books = entries.filter((e) => e.action.startsWith('books.'));
    expect([...new Set(books.map((e) => e.action))].sort()).toEqual(['books.closed', 'books.reopened', 'books.spent', 'books.spent_undone']);
    expect(JSON.stringify(books)).not.toMatch(/إيجار|كهرباء/);
  });
});

describe('months that nobody closed', () => {
  const EARLIER = monthAfter(LAST, -1);
  let shop: Shop;
  /** Three metres cut in the month before last, two in the last one, from a roll whose metre cost 20. */
  beforeAll(async () => {
    shop = await newShop('B17', { modules: ['stock'] });
    const cloth = await saveCloth(shop.owner, null, { nameAr: 'توراي', nameEn: '', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '25', minMetres: '', active: true });
    const rolls = cloth.ok ? await takeRollsIn(shop.owner, cloth.id, 'm', [{ length: '20', lot: '', price: '400' }]) : null;
    for (const [month, cm] of [[EARLIER, 300], [LAST, 200]] as const) {
      const order = await take(shop);
      expect(await recordCut(shop.owner, order.itemId, [{ number: (rolls?.ok && rolls.numbers[0]) || 0, cm }])).toMatchObject({ ok: true });
      await asOwner((c) => c.query("UPDATE stock_moves SET cut_at = $3 WHERE tenant_id = $1 AND item_id = $2 AND kind = 'cut'", [shop.tenantId, order.itemId, new Date(`${month}-15T09:00:00Z`)]));
    }
  });
  const cloths = async () => Promise.all([EARLIER, LAST].map(async (m) => { const v = await monthView(shop.owner, m); return [v.figures.cloth, v.closed]; }));

  it('each keep their own cloth when a later one is closed, and are opened again one by one', async () => {
    expect(await cloths()).toEqual([[6_000, false], [4_000, false]]);
    // It is written when they are closed: until then the file is without it, and its page says so.
    expect(await filesView(shop.owner, LAST)).toMatchObject({ usedWaits: { amount: 4_000, what: 'cloth' }, closable: true });
    expect(await entriesFile(shop.owner, LAST, WORDS)).not.toContain('used');
    expect(await closeMonth(shop.owner, LAST)).toEqual({ ok: true, month: LAST });
    expect(await cloths()).toEqual([[6_000, true], [4_000, true]]);
    expect(await filesView(shop.owner, LAST)).toMatchObject({ usedWaits: null, closed: true, closedTo: LAST });
    expect(await entriesFile(shop.owner, LAST, WORDS)).toContain(`used ${LAST}`);
    expect(await reopenMonth(shop.owner)).toEqual({ ok: true, month: LAST });
    expect(await cloths()).toEqual([[6_000, true], [4_000, false]]);
    expect(await reopenMonth(shop.owner)).toEqual({ ok: true, month: EARLIER });
    expect(await cloths()).toEqual([[6_000, false], [4_000, false]]);
    // The first of all had nothing before it: what is older than any paper isn't a month of the shop's.
    for (let i = 0; i < 40 && (await reopenMonth(shop.owner)).ok; i += 1);
    expect(await reopenMonth(shop.owner)).toEqual({ ok: false });
    expect(await stands(shop, 'stock')).toBe(0);
  });

  it('keep it though the stock was switched off since', async () => {
    expect(await switchModule(shop.owner, 'stock', false)).toEqual({ ok: true });
    expect(await cloths()).toEqual([[6_000, false], [4_000, false]]);
    expect(await closeMonth(shop.owner, LAST)).toEqual({ ok: true, month: LAST });
    expect(await cloths()).toEqual([[6_000, true], [4_000, true]]);
    expect(await stands(shop, 'stock')).toBe(-10_000);
  });
});

describe('wages nobody agreed to, and what is ahead', () => {
  it('stay a cost of their month, and the weeks ahead have what the insurance is owed and the month to come', async () => {
    const shop = await newShop('B18', { modules: ['team'] }), staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: 'سالم', role: 'tailor' } }));
    const file = { idNumber: '2412345678', iban: 'SA0380000000608010167519', joinedOn: '2020-01-01', leftOn: '', pay: 'month', basic: '3000', housing: '1000', other: '', rate: '', payFrom: '', insurance: 'foreign', attends: false, language: 'ar', leaveLeft: '' };
    expect(await savePerson(shop.owner, staff.id, file, {})).toEqual({ ok: true });
    // People has worked in the shop since the month before last.
    const EARLIER = monthAfter(LAST, -1);
    await asOwner(async (c) => {
      await c.query("UPDATE tenant_modules SET on_at = $2 WHERE tenant_id = $1 AND module = 'team'", [shop.tenantId, new Date(`${EARLIER}-10T09:00:00Z`)]);
      await c.query("UPDATE tenants SET trial_ends_at = '2029-01-01' WHERE id = $1", [shop.tenantId]);
    });
    const wages = async (m: string) => { const v = await monthView(shop.owner, m); return [v.figures.wages, v.wagesWait]; };
    expect([await wages(EARLIER), await wages(LAST), await wages(monthAfter(EARLIER, -1))]).toEqual([[408_000, true], [408_000, true], [0, false]]);
    expect(await approveMonth(shop.owner, LAST, (await payMonth(shop.owner, LAST))?.draft?.seen ?? '')).toMatchObject({ ok: true });
    expect([await wages(EARLIER), await wages(LAST)]).toEqual([[408_000, true], [408_000, false]]);

    // On the 20th of the month to come: what is owed of the month agreed to, the wages of three months, and their insurance by the 15th of the next.
    expect(await setRight(shop.owner, { bank: '50000', cash: '', why: '' })).toMatchObject({ ok: true });
    const next = monthAfter(MONTH), after = monthAfter(next), at = new Date(`${next}-20T09:00:00Z`), today = `${next}-20`;
    const rows = async (key: string) => (await boxesView(shop.owner, at)).ahead?.rows.filter((r) => r.key === key).map((r) => [r.of, r.day, r.amount, r.guess, r.late]);
    expect(await rows('wages')).toEqual([[null, today, -400_000, false, false]]);
    expect(await rows('wagesMonth')).toEqual([[MONTH, today, -400_000, true, true], [next, lastOf(next), -400_000, true, false], [after, lastOf(after), -400_000, true, false]]);
    expect((await rows('insurance'))?.sort()).toEqual([[LAST, today, -8_000, false, true], [MONTH, today, -8_000, true, true], [next, `${after}-15`, -8_000, true, false]].sort());
    // Once it is paid it isn't there any more.
    await spend(shop, { what: 'التأمينات', kind: 'insurance', amount: '80', invoice: false });
    expect((await rows('insurance'))?.map((r) => r[0])).toEqual([MONTH, next]);
  });
});

describe('an order without its invoice', () => {
  it('is shown at its price before VAT, and isn’t in the sales until the shop says how it stands', async () => {
    const shop = await newShop('B19');
    // Without the showroom's address no invoice can be issued: it waits, with the VAT in its price already.
    await asOwner((c) => c.query('UPDATE branches SET address = NULL WHERE tenant_id = $1', [shop.tenantId]));
    const order = await take(shop);
    await deliver(shop, order);
    expect((await ordersView(shop.owner, null)).orders).toMatchObject([{ id: order.id, net: 40_000 }]);
    expect(await monthView(shop.owner, null)).toMatchObject({ uninvoiced: 1, unsaid: false });
    // One from before the shop was registered had no VAT in it.
    await asOwner((c) => c.query("UPDATE tenants SET invoices_from = now() + interval '1 day' WHERE id = $1", [shop.tenantId]));
    expect((await ordersView(shop.owner, null)).orders).toMatchObject([{ id: order.id, net: 46_000 }]);
    // Nobody said whether it is registered: nothing is a sale until they do.
    await asOwner((c) => c.query('UPDATE tenants SET vat_number = NULL, no_vat = false, invoices_from = NULL WHERE id = $1', [shop.tenantId]));
    expect(await monthView(shop.owner, null)).toMatchObject({ uninvoiced: 1, unsaid: true, ways: { vat: false } });
  });
});

describe('two showrooms', () => {
  it('each have their own sales and rent, and share the rest by their pieces', async () => {
    const shop = await newShop('B14'), other = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض ثانٍ', kind: 'showroom', address: 'الدمام' } }))).id;
    await take(shop, { branchId: other, quantity: 3 });
    await spend(shop, { what: 'إيجار الثاني', kind: 'rent', amount: '460', branch: other });
    await spend(shop, { what: 'إنترنت', kind: 'other', amount: '115' });
    const view = await monthView(shop.owner, null), day: Day = TODAY;
    expect(view.today).toBe(day);
    // Four pieces, and 100 before VAT that is nobody's own.
    expect(view.branches).toEqual([
      { id: shop.branchId, nameAr: 'فرع B14', nameEn: null, sales: 24_348, pieces: 1, own: 0, shared: 2_500, profit: 21_848 },
      { id: other, nameAr: 'معرض ثانٍ', nameEn: null, sales: 120_000, pieces: 3, own: 40_000, shared: 7_500, profit: 72_500 },
    ]);
    expect(view.branches.reduce((s, b) => s + b.profit, 0)).toBe(view.figures.profit);
    expect(view.even).toEqual({ fixed: 50_000, goods: 0, leaves: 36_087, pieces: 2 });
    expect(await priceStart(shop.owner)).toMatchObject({ registered: true, cloths: [], work: null, month: MONTH, pieces: 4, fixed: 12_500 });
  });
});
