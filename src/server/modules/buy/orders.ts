import 'server-only';
import { isLengthUnit, parseLength, parseQuantity, parseRiyals, QUANTITY_MAX, ROLL_MAX_CM, type SupplyUnit } from '@/domain/amounts';
import { addDays, daysBetween, isDay, riyadhDay, type Day } from '@/domain/calendar';
import { buys } from '@/domain/modules/buy/access';
import {
  EXPECTED_MAX_DAYS, holdsSeveral, isLate, isLineUnit, isOnTheWay, keptOf, LINES_MAX, parseCount, PURCHASE_NOTE_MAX, shortageOf, toCome, TOTAL_MAX, totalsOf, unitsFor, vatOn,
  type GoodsKind, type LineKind, type LineUnit, type OrderTotals, type PurchaseState, type ReturnReason, type Shortage,
} from '@/domain/modules/buy/order';
import { VAT_PERCENT } from '@/domain/order';
import { audit } from '../../audit';
import { nextNumber } from '../../counters';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import type { RollNow, StockGood } from '../registry';
import { assertBuys, assertReceives } from './access';
import { listsOf } from './lists';
import { dateOf, lineRow, loadAccount, loadAccounts, loadOrders, lockPurchase, STILL_OPEN, type Line, type Move, type Purchase } from './load';
import { reprice } from './prices';
import { openBills } from './suppliers';

/*
 * Purchase orders (decisions 432 and 433): the list, one's own page, its form, and what the owner does
 * with it. The cutter sees those that are on their way, and what came of them, without one amount: none
 * is in what the services give for them.
 */

type Name = { nameAr: string; nameEn: string | null };

export interface OrderRow {
  number: number;
  supplier: Name;
  state: PurchaseState;
  late: boolean;
  createdAt: Date;
  expectedOn: Day;
  doneAt: Date | null;
  lines: (Name & { unit: LineUnit; count: number })[];
  /** The owner's alone */
  totals: OrderTotals | null;
}

export interface OrderList {
  /** Drafts, and what is on its way: the soonest expected first */
  open: OrderRow[];
  /** Received or cancelled, the latest first */
  past: OrderRow[];
  /** The number of the last of them, to read the older ones from; null when there are none */
  older: number | null;
  coming: { count: number; next: Day | null; late: number };
  /** The owner's alone: what is on its way with VAT, what the shop owes, and what it bought this month */
  money: { coming: number; owed: number; late: number; month: number } | null;
  /** How many suppliers there are to order from */
  suppliers: number;
}

/** Orders received, or cancelled, on one page. */
export const PAST_PAGE = 30;

const rowOf = (o: Purchase, today: Day, amounts: boolean): OrderRow => ({
  number: o.number, supplier: o.supplier, state: o.state, late: isLate(o.state, o.expectedOn, today), createdAt: o.createdAt, expectedOn: o.expectedOn, doneAt: o.doneAt,
  lines: o.lines.map((l) => ({ nameAr: l.nameAr, nameEn: l.nameEn, unit: l.unit, count: l.count })), totals: amounts ? totalsOf(o.lines, o.vatPercent) : null,
});

/** `before`: the number of the last received order that was read. */
export async function orderList(viewer: Viewer, before: number | null, now: Date = new Date()): Promise<OrderList> {
  assertReceives(viewer);
  const amounts = buys(viewer.role);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const open = (await loadOrders(tx, STILL_OPEN)).filter((o) => amounts || o.state !== 'draft').sort((a, b) => Number(isOnTheWay(b.state)) - Number(isOnTheWay(a.state)) || a.expectedOn.localeCompare(b.expectedOn) || b.number - a.number);
    // One cancelled before it was sent never concerned the cutter.
    const past = await loadOrders(tx, { NOT: STILL_OPEN, ...(before === null ? {} : { number: { lt: before } }), ...(amounts ? {} : { cancelledAt: null }) }, PAST_PAGE + 1);
    const coming = open.filter((o) => isOnTheWay(o.state));
    const accounts = amounts ? [...(await loadAccounts(tx)).values()] : [];
    const page = past.slice(0, PAST_PAGE);
    return {
      open: open.map((o) => rowOf(o, today, amounts)),
      past: page.map((o) => rowOf(o, today, amounts)),
      older: past.length > PAST_PAGE ? (page.at(-1)?.number ?? null) : null,
      coming: { count: coming.length, next: coming.map((o) => o.expectedOn).sort()[0] ?? null, late: coming.filter((o) => isLate(o.state, o.expectedOn, today)).length },
      money: amounts
        ? {
            coming: coming.reduce((sum, o) => sum + stillToPay(o), 0),
            owed: accounts.reduce((sum, a) => sum + a.owed, 0),
            late: accounts.flatMap(openBills).filter((b) => b.dueOn < today).length,
            month: accounts.flatMap((a) => a.bills).reduce((sum, b) => (b.kind !== 'opening' && b.day.slice(0, 7) === today.slice(0, 7) ? sum + (b.kind === 'credit' ? -b.total : b.total) : sum), 0),
          }
        : null,
      suppliers: await tx.buySupplier.count({ where: { active: true } }),
    };
  });
}

/** What is still to come of an order, with VAT. */
function stillToPay(o: Purchase): number {
  const net = o.lines.reduce((sum, l) => sum + toCome(l, o.moves) * (l.price ?? 0), 0);
  return net + vatOn(net, o.vatPercent);
}

/* ---------- one purchase order ---------- */

export interface OrderLine extends Name {
  id: string;
  kind: LineKind;
  stockId: string | null;
  studio: StockGood['studio'];
  unit: LineUnit;
  /** What a supply is counted in, for what a pack of it holds */
  counted: SupplyUnit | null;
  count: number;
  content: number | null;
  /** In the shop now, and still to come */
  kept: number;
  toCome: number;
  price: number | null;
  shortage: Shortage | null;
}

/** A row of what a delivery brought, or of what went back of it. */
export interface GoodsRow extends Name {
  id: string;
  kind: GoodsKind;
  unit: LineUnit;
  counted: SupplyUnit | null;
  isCloth: boolean;
  count: number;
  content: number | null;
  roll: number | null;
  lot: string | null;
  reason: ReturnReason | null;
  /** The owner's alone */
  amount: number | null;
  at: Date;
}

export interface Delivery {
  id: string;
  at: Date;
  by: Name | null;
  theirNumber: string | null;
  /** The invoice recorded for it: the owner's alone */
  bill: { id: string; number: string | null } | null;
  /** None is to come: it was sent in exchange */
  noBill: boolean;
  /** It was typed by mistake, and taken back */
  undone: boolean;
  /** Nothing of it was cut or went back, so that it still can be */
  undoable: boolean;
  came: GoodsRow[];
  went: GoodsRow[];
}

export interface OrderPage {
  number: number;
  state: PurchaseState;
  late: boolean;
  cutShort: boolean;
  supplier: Name & { id: string; person: string | null; /** The owner's alone */ mobile: string | null; language: 'ar' | 'en'; vat: boolean };
  branch: Name;
  by: Name | null;
  createdAt: Date;
  sentAt: Date | null;
  doneAt: Date | null;
  expectedOn: Day;
  askedOn: Day | null;
  note: string | null;
  vatPercent: number;
  lines: OrderLine[];
  totals: OrderTotals | null;
  /** The latest first */
  deliveries: Delivery[];
  /** The owner's alone: its invoices and credit notes in force, with what is left to pay of each */
  bills: { id: string; kind: string; number: string | null; total: number; open: number }[];
  stock: boolean;
  /** What of it is sold beside the thobes goes on this branch's shelf */
  shelf: boolean;
}

export async function orderPage(viewer: Viewer, number: number, now: Date = new Date()): Promise<OrderPage | null> {
  assertReceives(viewer);
  const amounts = buys(viewer.role);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const [o] = await loadOrders(tx, { number });
    if (!o || (!amounts && !seenByCutter(o))) return null;
    const supplier = await tx.buySupplier.findUniqueOrThrow({ where: { id: o.supplierId }, select: { id: true, nameAr: true, nameEn: true, person: true, mobile: true, language: true, vatNumber: true } });
    const { stock, retail, of: goods } = await listsOf(tx, now);
    const good = (l: Line) => (l.stockId ? goods.get(l.stockId) : undefined);
    const rolls = (await stock?.rollsNow?.(tx, o.moves.flatMap((m) => m.roll ?? []))) ?? new Map<number, RollNow>();
    const account = amounts ? await loadAccount(tx, o.supplierId) : null;
    const covering = new Set(o.receipts.flatMap((r) => r.billId ?? []));
    const bills = (account?.bills ?? []).filter((b) => covering.has(b.id) || b.orderId === o.id);
    return {
      number: o.number, state: o.state, late: isLate(o.state, o.expectedOn, riyadhDay(now)), cutShort: o.cutShort,
      supplier: { id: supplier.id, nameAr: supplier.nameAr, nameEn: supplier.nameEn, person: supplier.person, mobile: amounts ? supplier.mobile : null, language: supplier.language, vat: supplier.vatNumber !== null },
      branch: o.branch, by: o.staff, createdAt: o.createdAt, sentAt: o.sentAt, doneAt: o.doneAt, expectedOn: o.expectedOn, askedOn: o.askedOn, note: o.note, vatPercent: o.vatPercent,
      lines: o.lines.map((l): OrderLine => {
        const shortage = shortageOf(l, l.kind === 'cloth' ? o.moves : [], o.vatPercent);
        return {
          id: l.id, kind: l.kind, stockId: l.stockId, nameAr: l.nameAr, nameEn: l.nameEn, studio: good(l)?.studio ?? null, unit: l.unit, counted: good(l)?.unit ?? null, count: l.count, content: l.content,
          kept: keptOf(l, o.moves), toCome: isOnTheWay(o.state) || o.state === 'draft' ? toCome(l, o.moves) : 0, price: amounts ? l.price : null, shortage: shortage && { cm: shortage.cm, worth: amounts ? shortage.worth : null },
        };
      }),
      totals: amounts ? totalsOf(o.lines, o.vatPercent) : null,
      deliveries: o.receipts.map((r): Delivery => {
        const rows = (moves: readonly Move[]) => moves.filter((m) => m.receiptId === r.id).flatMap((m): GoodsRow[] => {
          const l = o.lines.find((x) => x.id === m.lineId);
          if (!l) return [];
          // One bought by its own unit holds one of it: nothing to say.
          const content = l.kind !== 'cloth' && l.unit === good(l)?.unit ? null : m.content;
          return [{
            id: m.id, kind: m.kind, nameAr: l.nameAr, nameEn: l.nameEn, unit: l.unit, counted: good(l)?.unit ?? null, isCloth: l.kind === 'cloth', count: m.count, content, roll: m.roll, lot: m.lot,
            reason: m.reason, amount: amounts ? m.amount : null, at: m.at,
          }];
        });
        const bill = account?.bills.find((b) => b.id === r.billId);
        const here = rows(o.moves);
        const came = here.filter((m) => m.kind === 'in');
        const undone = !came.length;
        return {
          id: r.id, at: r.at, by: r.staff, theirNumber: r.theirNumber, bill: bill ? { id: bill.id, number: bill.number } : null, noBill: r.noBill, undone,
          undoable: !undone && here.length === came.length && came.every((m) => m.roll === null || !stock || rolls.get(m.roll)?.whole === true) && (amounts || !r.billId),
          // A lower price that was agreed says nothing without its amount.
          came: undone ? rows(o.mistakes).filter((m) => m.kind === 'in') : came, went: here.filter((m) => m.kind !== 'in' && (amounts || m.kind !== 'less')),
        };
      }).reverse(),
      bills: bills.map((b) => ({ id: b.id, kind: b.kind, number: b.number, total: b.total, open: account?.open.get(b.id) ?? 0 })),
      stock: stock !== null, shelf: retail !== null && o.lines.some((l) => l.kind === 'goods'),
    };
  });
}

/** The cutter has nothing to do with a draft, nor with one that was cancelled before it was sent. */
const seenByCutter = (o: Pick<Purchase, 'state'>): boolean => o.state !== 'draft' && o.state !== 'cancelled';

/* ---------- its form ---------- */

/** One thing of an order, as the form sends it. */
export interface LineInput {
  /** "cloth:", "supply:" or "goods:" with its id, or "other" with a name */
  good: string;
  name: string;
  unit: string;
  count: string;
  /** What each holds: a roll's length, a pack's quantity */
  content: string;
  /** For one, before VAT */
  price: string;
}

export interface OrderInput {
  supplierId: string;
  branchId: string;
  expectedOn: string;
  note: string;
  /** What the rolls' lengths are typed in */
  lengths: string;
  lines: LineInput[];
}

export type LineField = 'good' | 'name' | 'unit' | 'count' | 'content' | 'price';
export type LineProblem = 'required' | 'invalid' | 'tooLong';
export type OrderField = 'supplier' | 'branch' | 'expectedOn' | 'note';
export interface OrderProblems {
  fields: Partial<Record<OrderField, LineProblem | 'past'>>;
  /** By the row they are in */
  lines: Partial<Record<LineField, LineProblem>>[];
  /** Nothing is ordered; or it comes to more than an order may */
  order: 'empty' | 'tooMuch' | null;
}

type SavedOrder = { ok: true; number: number };
export type SaveOrderResult = SavedOrder | { ok: false; reason: 'notFound' | 'received' | 'over' } | { ok: false; reason: 'invalid'; problems: OrderProblems } | SavedBefore<SavedOrder>;

const LINE_NAME_MAX = 80;
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();
/** Nothing was chosen or typed in the row. */
const isEmpty = (l: LineInput): boolean => !l.good && !oneLine(l.name) && !l.count.trim() && !l.price.trim();

interface ReadLine {
  kind: LineKind;
  stockId: string | null;
  nameAr: string;
  nameEn: string | null;
  unit: LineUnit;
  count: number;
  content: number | null;
  price: number | null;
}

/** A row of the form, against the stock's lists. */
function readLine(l: LineInput, known: ReadonlyMap<string, Pick<StockGood, 'kind' | 'id' | 'nameAr' | 'nameEn' | 'unit'>>, lengths: 'm' | 'yd'): { problems: Partial<Record<LineField, LineProblem>>; line: ReadLine } {
  const problems: Partial<Record<LineField, LineProblem>> = {};
  const good = known.get(l.good);
  const other = l.good === 'other';
  const name = oneLine(l.name);
  if (!l.good) problems.good = 'required';
  else if (!good && !other) problems.good = 'invalid';
  if (other && !name) problems.name = 'required';
  if (other && name.length > LINE_NAME_MAX) problems.name = 'tooLong';
  const kind: LineKind = good?.kind ?? 'other';
  const unit = kind === 'cloth' ? 'roll' : l.unit;
  if (!isLineUnit(unit) || !unitsFor(kind, good?.unit ?? null).includes(unit)) problems.unit = 'required';
  const count = parseCount(l.count);
  if (!count) problems.count = l.count.trim() ? 'invalid' : 'required';
  let content: number | null = null;
  if (isLineUnit(unit) && holdsSeveral(kind, unit, good?.unit ?? null) && l.content.trim()) {
    content = kind === 'cloth' ? parseLength(l.content, lengths) : parseQuantity(l.content, good?.unit ?? 'metre');
    if (!content || content > (kind === 'cloth' ? ROLL_MAX_CM : QUANTITY_MAX)) problems.content = 'invalid';
  }
  const price = l.price.trim() ? parseRiyals(l.price) : null;
  if (l.price.trim() && price === null) problems.price = 'invalid';
  return { problems, line: { kind, stockId: good?.id ?? null, nameAr: good?.nameAr ?? name, nameEn: good?.nameEn ?? null, unit: isLineUnit(unit) ? unit : 'piece', count: count ?? 0, content, price } };
}

/** Saves a purchase order: a new one, or one that nothing came of yet (`number`). One that was sent is a draft again, since its supplier has to be told. */
export async function saveOrder(viewer: Viewer, number: number | null, input: OrderInput, send: Send | null = null): Promise<SaveOrderResult> {
  assertBuys(viewer);
  const now = new Date();
  const today = riyadhDay(now);
  return saveOnce(viewer.tenantId, send, `buy.order:${number ?? 'new'}`, async (tx): Promise<SavedOrder | Extract<SaveOrderResult, { ok: false; reason: 'notFound' | 'received' | 'over' | 'invalid' }>> => {
    await assertModule(tx, 'buy', now);
    const before = number === null ? null : await lockPurchase(tx, number);
    if (number !== null) {
      if (!before) return { ok: false, reason: 'notFound' };
      if (before.state === 'cancelled' || before.state === 'done') return { ok: false, reason: 'over' };
      if (before.receipts.length) return { ok: false, reason: 'received' };
    }
    const fields: OrderProblems['fields'] = {};
    const supplier = isUuid(input.supplierId) ? await tx.buySupplier.findUnique({ where: { id: input.supplierId }, select: { id: true, active: true, vatNumber: true } }) : null;
    if (!supplier || (!supplier.active && supplier.id !== before?.supplierId)) fields.supplier = 'required';
    const branch = isUuid(input.branchId) ? await tx.branch.findFirst({ where: { id: input.branchId, OR: [{ active: true }, { id: before?.branchId ?? input.branchId }] }, select: { id: true, active: true } }) : null;
    if (!branch || (!branch.active && branch.id !== before?.branchId)) fields.branch = 'required';
    if (!isDay(input.expectedOn)) fields.expectedOn = 'required';
    else if (input.expectedOn < today) fields.expectedOn = 'past';
    else if (daysBetween(today, input.expectedOn) > EXPECTED_MAX_DAYS) fields.expectedOn = 'invalid';
    const note = input.note.replace(/\r\n?/g, '\n').trim() || null;
    if (note && note.length > PURCHASE_NOTE_MAX) fields.note = 'tooLong';

    // What a section no longer says anything of, because it was switched off, stays what the order says it is.
    const { all: goods } = await listsOf(tx, now);
    const known = new Map<string, Pick<StockGood, 'kind' | 'id' | 'nameAr' | 'nameEn' | 'unit'>>();
    for (const l of before?.lines ?? []) if (l.stockId && l.kind !== 'other') known.set(`${l.kind}:${l.stockId}`, { kind: l.kind, id: l.stockId, nameAr: l.nameAr, nameEn: l.nameEn, unit: null });
    for (const g of goods) known.set(`${g.kind}:${g.id}`, g);
    const rows = input.lines.slice(0, LINES_MAX).map((l) => (isEmpty(l) ? null : readLine(l, known, isLengthUnit(input.lengths) ? input.lengths : 'm')));
    const lines = rows.flatMap((r) => (r ? [r.line] : []));
    const problems: OrderProblems = { fields, lines: rows.map((r) => r?.problems ?? {}), order: !lines.length ? 'empty' : null };
    const vatPercent = supplier?.vatNumber ? VAT_PERCENT : 0;
    const { total } = totalsOf(lines, vatPercent);
    if (total > TOTAL_MAX) problems.order = 'tooMuch';
    if (problems.order || Object.keys(fields).length || problems.lines.some((p) => Object.keys(p).length)) return { ok: false, reason: 'invalid', problems };
    if (!supplier || !branch) return { ok: false, reason: 'notFound' };

    const data = { supplierId: supplier.id, branchId: branch.id, vatPercent, expectedOn: dateOf(input.expectedOn), note };
    let order: { id: string; number: number };
    if (before) {
      await tx.buyLine.deleteMany({ where: { orderId: before.id } });
      order = await tx.buyOrder.update({ where: { id: before.id }, data: { ...data, sentAt: null, askedOn: null }, select: { id: true, number: true } });
    } else order = await tx.buyOrder.create({ data: { ...data, number: await nextNumber(tx, 'purchase'), staffId: viewer.staffId, createdAt: now }, select: { id: true, number: true } });
    await tx.buyLine.createMany({ data: lines.map((l, position) => ({ ...lineRow(l), orderId: order.id, position })) });
    await audit(tx, { actorId: viewer.staffId, action: before ? 'buy.order_changed' : 'buy.order_made', entity: 'buy_order', entityId: order.id, after: { number: order.number, supplierId: supplier.id, total } });
    return { ok: true, number: order.number };
  });
}

/* ---------- what the owner does with it ---------- */

export type OrderActResult = { ok: true } | { ok: false; reason: 'notFound' | 'over' | 'past' | 'invalid' | 'received' };

/** One change of a purchase order, held while it is made. `said`: what the log keeps of it, beside its number and its supplier. */
async function change(viewer: Viewer, number: number, now: Date, work: (tx: TenantDb, o: Purchase) => Promise<{ action: string; said?: Record<string, string | number | boolean | null> } | Extract<OrderActResult, { ok: false }>>): Promise<OrderActResult> {
  return withTenant(viewer.tenantId, async (tx): Promise<OrderActResult> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    if (!o || (!buys(viewer.role) && !seenByCutter(o))) return { ok: false, reason: 'notFound' };
    const done = await work(tx, o);
    if ('ok' in done) return done;
    await audit(tx, { actorId: viewer.staffId, action: done.action, entity: 'buy_order', entityId: o.id, after: { number, supplierId: o.supplierId, ...done.said } });
    return { ok: true };
  });
}

/** The owner sent the message to the supplier: the order is on its way, and the day asked for is the one it is judged by. */
export async function markSent(viewer: Viewer, number: number, now: Date = new Date()): Promise<OrderActResult> {
  assertBuys(viewer);
  return change(viewer, number, now, async (tx, o) => {
    if (o.state !== 'draft') return { ok: false, reason: 'over' };
    if (o.expectedOn < riyadhDay(now)) return { ok: false, reason: 'past' };
    await tx.buyOrder.update({ where: { id: o.id }, data: { sentAt: now, askedOn: dateOf(o.expectedOn) } });
    return { action: 'buy.order_sent' };
  });
}

/** The supplier said another day. The day that was asked for stays: it is what its record goes by. */
export async function setExpected(viewer: Viewer, number: number, day: string, now: Date = new Date()): Promise<OrderActResult> {
  assertReceives(viewer);
  const today = riyadhDay(now);
  if (!isDay(day) || daysBetween(today, day) > EXPECTED_MAX_DAYS) return { ok: false, reason: 'invalid' };
  if (day < today) return { ok: false, reason: 'past' };
  return change(viewer, number, now, async (tx, o) => {
    if (!isOnTheWay(o.state)) return { ok: false, reason: 'over' };
    await tx.buyOrder.update({ where: { id: o.id }, data: { expectedOn: dateOf(day) } });
    return { action: 'buy.order_expected', said: { from: o.expectedOn, to: day } };
  });
}

/** It won't come: nothing of it did, and it is cancelled; or the rest of it won't, and it is over. */
export async function endOrder(viewer: Viewer, number: number, now: Date = new Date()): Promise<OrderActResult> {
  assertBuys(viewer);
  return change(viewer, number, now, async (tx, o) => {
    if (o.state === 'cancelled' || o.state === 'done') return { ok: false, reason: 'over' };
    if (o.state === 'part') {
      await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: now, cutShort: true } });
      return { action: 'buy.order_ended' };
    }
    await tx.buyOrder.update({ where: { id: o.id }, data: { cancelledAt: now } });
    return { action: 'buy.order_cancelled' };
  });
}

/** It was cancelled, or ended before all of it came, by mistake: it is open again, a draft when nothing of it came. */
export async function reopenOrder(viewer: Viewer, number: number, now: Date = new Date()): Promise<OrderActResult> {
  assertBuys(viewer);
  return change(viewer, number, now, async (tx, o) => {
    if (o.state === 'cancelled') await tx.buyOrder.update({ where: { id: o.id }, data: { cancelledAt: null, sentAt: null, askedOn: null } });
    else if (o.cutShort) await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: null, cutShort: false } });
    else return { ok: false, reason: 'over' };
    return { action: 'buy.order_reopened' };
  });
}

type Priced = { ok: true; number: number };
export type SetPricesResult = Priced | { ok: false; reason: 'notFound' | 'over' } | { ok: false; reason: 'invalid'; problems: Record<string, 'invalid'>; tooMuch: boolean } | SavedBefore<Priced>;

/** Puts the prices right, by the id of the line: what the supplier said since, or its invoice. An empty one is one nobody knows. What the rolls cost follows. */
export async function setPrices(viewer: Viewer, number: number, typed: Readonly<Record<string, string>>, send: Send | null = null): Promise<SetPricesResult> {
  assertBuys(viewer);
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `buy.prices:${number}`, async (tx): Promise<Priced | Extract<SetPricesResult, { ok: false; reason: 'notFound' | 'over' | 'invalid' }>> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.state === 'cancelled') return { ok: false, reason: 'over' };
    const problems: Record<string, 'invalid'> = {};
    const lines = o.lines.map((l) => {
      const text = typed[l.id];
      if (text === undefined) return l;
      const price = text.trim() ? parseRiyals(text) : null;
      if (text.trim() && price === null) problems[l.id] = 'invalid';
      return { ...l, price };
    });
    const { total } = totalsOf(lines, o.vatPercent);
    if (Object.keys(problems).length || total > TOTAL_MAX) return { ok: false, reason: 'invalid', problems, tooMuch: total > TOTAL_MAX };
    const changed = lines.filter((l) => o.lines.find((b) => b.id === l.id)?.price !== l.price);
    if (changed.length) {
      for (const l of changed) await tx.buyLine.update({ where: { id: l.id }, data: { price: l.price } });
      await reprice(tx, o, { ...o, lines });
      // How much of its invoices is cloth goes by these prices.
      const bills = await tx.buyBill.findMany({ where: { removedAt: null, OR: [{ orderId: o.id }, { receipts: { some: { orderId: o.id } } }] }, select: { id: true } });
      for (const b of bills) await emit(tx, 'bill.recorded', b.id, now);
      await audit(tx, { actorId: viewer.staffId, action: 'buy.order_priced', entity: 'buy_order', entityId: o.id, before: { total: totalsOf(o.lines, o.vatPercent).total }, after: { number, supplierId: o.supplierId, total } });
    }
    return { ok: true, number };
  });
}

/** The earliest day an order can still be expected on, for its form. */
export const earliest = (now: Date): Day => riyadhDay(now);
export const latest = (now: Date): Day => addDays(riyadhDay(now), EXPECTED_MAX_DAYS);
