import 'server-only';
import { isLengthUnit, LOT_MAX, parseLength, parseQuantity, parseRiyals, QUANTITY_MAX, readLot, ROLL_MAX_CM, type SupplyUnit } from '@/domain/amounts';
import { addDays, daysBetween, isDay, riyadhDay, type Day } from '@/domain/calendar';
import { buys } from '@/domain/modules/buy/access';
import { BILL_NUMBER_MAX } from '@/domain/modules/buy/account';
import { readBill, readBillNumber, type BillProblem } from '@/domain/modules/buy/bill';
import {
  costOf, EXPECTED_DAYS, EXPECTED_MAX_DAYS, holdsSeveral, isComplete, isOnTheWay, isReturnReason, isReturnWay, keptOf, ONE, parseCount, ROLLS_AT_ONCE, shares, toCome, TOTAL_MAX, vatOn,
  type LineKind, type LineUnit, type PurchaseState, type ReturnReason, type ReturnWay,
} from '@/domain/modules/buy/order';
import { purchaseNumber } from '@/domain/order';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { Refusal, refusable } from '../../refusal';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule, portOf } from '../gate';
import type { ShelfGoods, StockGood } from '../registry';
import { assertBuys, assertReceives } from './access';
import { numberTaken, writeBill } from './bills';
import { isKept, listsOf, type Lists } from './lists';
import { dateOf, loadOrder, lockPurchase, lockSupplier, type Line, type Move, type Purchase } from './load';
import { eachOf, reprice, takesVatOff } from './prices';

/*
 * What comes of a purchase order, and what goes back (decision 434): goods are received roll by roll, each
 * with its length and its dye lot, and go into the stock at once; a delivery typed by mistake is taken back;
 * what is flawed goes back for its value or for another one, or is kept for less. Products go on the shelf of
 * the branch the order is for (decision 498). The order is held first, then its supplier, then the stock, then
 * the shelf.
 */

type Name = { nameAr: string; nameEn: string | null };
type LineProblem = 'required' | 'invalid' | 'tooLong' | 'tooMany';

const isOpen = (o: Purchase): boolean => isOnTheWay(o.state) || o.state === 'draft';
/** The cutter receives what was sent; what the owner bought in person, only the owner knows of. */
const mayReceive = (viewer: Viewer, o: Purchase): boolean => buys(viewer.role) || o.state !== 'draft';

/* ---------- receiving ---------- */

export interface ReceiveLine extends Name {
  id: string;
  kind: LineKind;
  studio: StockGood['studio'];
  unit: LineUnit;
  counted: SupplyUnit | null;
  count: number;
  toCome: number;
  content: number | null;
  /** Each roll is measured on its own; or how many a pack holds is asked */
  asks: 'rolls' | 'content' | null;
  /** It is counted once it came: in the stock, or on a shelf */
  kept: boolean;
  /** For one, before VAT: the owner's alone */
  price: number | null;
}

export interface ReceivePage {
  number: number;
  state: PurchaseState;
  supplier: Name & { vat: boolean };
  branch: Name;
  lines: ReceiveLine[];
  /** Another one is to come in place of what went back: it may come without an invoice */
  exchange: boolean;
  /** The invoice that was recorded before its goods, which goes with this delivery: the owner's alone */
  ahead: { number: string | null } | null;
  vatPercent: number;
  today: Day;
}

/** What a line's receipt has to say for the stock, or for the shelf. */
function asks(line: Line, lists: Lists): ReceiveLine['asks'] {
  if (!isKept(lists, line.kind)) return null;
  if (line.kind === 'cloth') return 'rolls';
  return holdsSeveral(line.kind, line.unit, lists.of.get(line.stockId ?? '')?.unit ?? null) ? 'content' : null;
}

/** An invoice of this order that came before its goods. */
const aheadOf = (tx: TenantDb, orderId: string) =>
  tx.buyBill.findFirst({ where: { orderId, kind: 'invoice', removedAt: null, receipts: { none: {} } }, orderBy: { createdAt: 'asc' }, select: { id: true, number: true } });

/** Another one is still to come in place of what went back. */
const waitsForExchange = (o: Purchase): boolean => o.lines.some((l) => toCome(l, o.moves) > 0 && o.moves.some((m) => m.lineId === l.id && m.kind === 'swap'));

/** What the form of a delivery asks; an order that is over says so by its state. */
export async function receivePage(viewer: Viewer, number: number, now: Date = new Date()): Promise<ReceivePage | null> {
  assertReceives(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const o = await loadOrder(tx, number);
    if (!o || !mayReceive(viewer, o)) return null;
    const lists = await listsOf(tx, now), goods = lists.of;
    const supplier = await tx.buySupplier.findUniqueOrThrow({ where: { id: o.supplierId }, select: { vatNumber: true } });
    const ahead = buys(viewer.role) ? await aheadOf(tx, o.id) : null;
    return {
      number, state: o.state, supplier: { ...o.supplier, vat: supplier.vatNumber !== null }, branch: o.branch, exchange: waitsForExchange(o), ahead: ahead && { number: ahead.number }, vatPercent: o.vatPercent, today: riyadhDay(now),
      lines: o.lines.map((l): ReceiveLine => ({
        id: l.id, kind: l.kind, nameAr: l.nameAr, nameEn: l.nameEn, studio: goods.get(l.stockId ?? '')?.studio ?? null, unit: l.unit, counted: goods.get(l.stockId ?? '')?.unit ?? null,
        count: l.count, toCome: toCome(l, o.moves), content: l.content, asks: asks(l, lists), kept: isKept(lists, l.kind), price: buys(viewer.role) ? l.price : null,
      })),
    };
  });
}

export interface ReceiveInput {
  /** What the rolls' lengths are typed in */
  lengths: string;
  /** By the line's id; a roll's length and dye lot for each that came */
  lines: Readonly<Record<string, { count: string; content: string; rolls: readonly { length: string; lot: string }[] }>>;
  /** It came in place of what went back, and no invoice comes with it */
  exchange: boolean;
  theirNumber: string;
  /** The invoice's day and what it comes to: the owner's alone. With an amount it is recorded at once */
  billDay: string;
  billTotal: string;
}

export interface ReceiveProblems {
  lines: Record<string, Partial<Record<'count' | 'content', LineProblem>>>;
  rolls: Record<string, Partial<Record<'length' | 'lot', LineProblem>>[]>;
  bill: Partial<Record<'number' | 'day' | 'total', BillProblem | 'taken'>>;
  /** Nothing came; or more than one delivery holds; or more of a supply than can be kept */
  delivery: 'empty' | 'tooMany' | 'tooMuch' | null;
}

type Received = { ok: true; receiptId: string };
export type ReceiveResult = Received | { ok: false; reason: 'notFound' | 'over' } | { ok: false; reason: 'invalid'; problems: ReceiveProblems } | SavedBefore<Received>;

interface Came {
  line: Line;
  count: number;
  content: number | null;
  lot: string | null;
}

/** Takes in what came of an order: into the stock, a row for each roll, and its invoice when the owner typed what it comes to. */
export async function receiveGoods(viewer: Viewer, number: number, input: ReceiveInput, send: Send | null = null): Promise<ReceiveResult> {
  assertReceives(viewer);
  const now = new Date();
  const owner = buys(viewer.role);
  return refusable<ReceiveResult>(() => saveOnce(viewer.tenantId, send, `buy.goods:${number}`, async (tx): Promise<Received | Extract<ReceiveResult, { ok: false; reason: 'notFound' | 'over' | 'invalid' }>> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    if (!o || !mayReceive(viewer, o)) return { ok: false, reason: 'notFound' };
    if (!isOpen(o)) return { ok: false, reason: 'over' };
    const lists = await listsOf(tx, now), { stock, retail } = lists;
    const lengths = isLengthUnit(input.lengths) ? input.lengths : 'm';
    const problems: ReceiveProblems = { lines: {}, rolls: {}, bill: {}, delivery: null };
    const came: Came[] = [];
    let rolls = 0;
    for (const line of o.lines) {
      const typed = input.lines[line.id];
      if (!typed?.count.trim()) continue;
      const count = parseCount(typed.count);
      if (count === null) {
        problems.lines[line.id] = { count: 'invalid' };
        continue;
      }
      if (!count) continue;
      const how = asks(line, lists);
      if (how !== 'rolls') {
        const unit = lists.of.get(line.stockId ?? '')?.unit ?? null;
        let content: number | null = line.kind !== 'cloth' && isKept(lists, line.kind) ? ONE : null;
        if (how === 'content') {
          content = parseQuantity(typed.content, unit ?? 'metre');
          if (!typed.content.trim()) problems.lines[line.id] = { content: 'required' };
          else if (!content || content * count > QUANTITY_MAX) problems.lines[line.id] = { content: 'invalid' };
        }
        came.push({ line, count, content, lot: null });
        continue;
      }
      rolls += count;
      if (count > ROLLS_AT_ONCE) {
        problems.lines[line.id] = { count: 'tooMany' };
        continue;
      }
      const found: Partial<Record<'length' | 'lot', LineProblem>>[] = [];
      for (let i = 0; i < count; i += 1) {
        const roll = typed.rolls[i] ?? { length: '', lot: '' };
        const p: Partial<Record<'length' | 'lot', LineProblem>> = {};
        const cm = parseLength(roll.length, lengths);
        if (!roll.length.trim()) p.length = 'required';
        else if (!cm || cm > ROLL_MAX_CM) p.length = 'invalid';
        const lot = readLot(roll.lot);
        if (lot && lot.length > LOT_MAX) p.lot = 'tooLong';
        found.push(p);
        came.push({ line, count: 1, content: cm, lot });
      }
      if (found.some((p) => Object.keys(p).length)) problems.rolls[line.id] = found;
    }
    if (rolls > ROLLS_AT_ONCE) problems.delivery = 'tooMany';
    else if (!came.length && !Object.keys(problems.lines).length) problems.delivery = 'empty';

    const exchange = input.exchange && waitsForExchange(o);
    const theirNumber = exchange ? null : readBillNumber(input.theirNumber);
    if (theirNumber && theirNumber.length > BILL_NUMBER_MAX) problems.bill.number = 'tooLong';
    // The supplier is held for its invoice, before the stock.
    const billed = owner && !exchange && input.billTotal.trim() !== '';
    const supplier = billed && (await lockSupplier(tx, o.supplierId)) ? await tx.buySupplier.findUniqueOrThrow({ where: { id: o.supplierId }, select: { vatNumber: true, creditDays: true } }) : null;
    const bill = supplier && readBill('invoice', { number: input.theirNumber, day: input.billDay, dueOn: '', total: input.billTotal, vat: '', note: '' }, { vat: supplier.vatNumber !== null, creditDays: supplier.creditDays }, riyadhDay(now));
    if (bill) {
      if (bill.problems.number) problems.bill.number = bill.problems.number;
      else if (await numberTaken(tx, o.supplierId, 'invoice', bill.data.number)) problems.bill.number = 'taken';
      if (bill.problems.day) problems.bill.day = bill.problems.day;
      if (bill.problems.total) problems.bill.total = bill.problems.total;
    }
    const wrong = () => problems.delivery !== null || [problems.lines, problems.rolls, problems.bill].some((p) => Object.keys(p).length > 0);
    if (wrong()) return { ok: false, reason: 'invalid', problems };

    let numbers: number[] = [];
    const off = await takesVatOff(tx), by = { staffId: viewer.staffId, at: now };
    if (stock) {
      const cloth = came.filter((c) => c.line.kind === 'cloth');
      const taken = await stock.takeIn?.(
        tx,
        {
          rolls: cloth.map((c) => ({ clothId: c.line.stockId ?? '', cm: c.content ?? 0, lot: c.lot, price: costOf(c.line.price, o.vatPercent, off) })),
          supplies: came.flatMap((c) => (c.line.kind === 'supply' && c.line.stockId && c.content !== null ? [{ supplyId: c.line.stockId, quantity: c.content * c.count }] : [])),
        },
        by,
      );
      if (!taken) return { ok: false, reason: 'invalid', problems: { ...problems, delivery: 'tooMuch' } };
      numbers = taken;
    }
    // The stock took its part already: what refuses now undoes that too.
    const products = retail ? came.filter((c) => c.line.kind === 'goods') : [];
    const onShelf = await retail?.shelfIn?.(
      tx,
      {
        branchId: o.branchId, ref: purchaseNumber(number),
        sizes: products.map((c) => ({ sizeId: c.line.stockId ?? '', quantity: (c.content ?? 0) * c.count, each: eachOf({ ...o, moves: [] }, { lineId: c.line.id, receiptId: '', count: c.count, content: c.content }, off) })),
      },
      by,
    );
    if (onShelf === null) throw new Refusal<ReceiveResult>({ ok: false, reason: 'invalid', problems: { ...problems, delivery: 'tooMuch' } });
    const shelfMoves = new Map(products.map((c, i) => [c, onShelf?.[i] ?? null]));
    const ahead = bill || exchange ? null : await aheadOf(tx, o.id);
    const receipt = await tx.buyReceipt.create({ data: { orderId: o.id, at: now, staffId: viewer.staffId, theirNumber, noBill: exchange, billId: ahead?.id ?? null }, select: { id: true } });
    let next = 0;
    const rows = came.map((c) => ({
      lineId: c.line.id, receiptId: receipt.id, kind: 'in' as const, count: c.count, content: c.content, roll: stock && c.line.kind === 'cloth' ? (numbers[next++] ?? null) : null, lot: c.lot, shelfMove: shelfMoves.get(c) ?? null, ...by,
    }));
    await tx.buyMove.createMany({ data: rows });
    const after = [...o.moves, ...rows.map((r) => ({ ...r, reason: null, amount: null }))];
    if (isComplete(o.lines, after)) await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: now } });
    if (bill) await writeBill(tx, viewer, null, { ...bill.data, supplierId: o.supplierId, kind: 'invoice', creditsId: null, orderId: o.id, receipts: [receipt.id] }, now);
    // Its invoice came before it: what of that is cloth is known now.
    if (ahead) await emit(tx, 'bill.recorded', ahead.id, now);
    await audit(tx, {
      actorId: viewer.staffId, action: 'buy.goods_in', entity: 'buy_order', entityId: o.id,
      after: { number, supplierId: o.supplierId, rolls: numbers.length, cm: came.reduce((sum, c) => sum + (c.line.kind === 'cloth' ? (c.content ?? 0) : 0), 0) },
    });
    return { ok: true, receiptId: receipt.id };
  }));
}

export type UndoGoodsResult = { ok: true } | { ok: false; reason: 'notFound' | 'billed' | 'touched' };

/**
 * A delivery was typed by mistake: it is taken back, out of the stock too, as long as nothing of it was cut,
 * counted otherwise or given back. The order waits for it again; an invoice that was recorded with it stays,
 * and goes with the next delivery.
 */
export async function undoGoods(viewer: Viewer, number: number, receiptId: string, now: Date = new Date()): Promise<UndoGoodsResult> {
  assertReceives(viewer);
  if (!isUuid(receiptId)) return { ok: false, reason: 'notFound' };
  return refusable(() => withTenant(viewer.tenantId, async (tx): Promise<UndoGoodsResult> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    const receipt = o?.receipts.find((r) => r.id === receiptId);
    if (!o || !receipt || !mayReceive(viewer, o)) return { ok: false, reason: 'notFound' };
    // Once the owner recorded its invoice, only the owner takes it back.
    if (receipt.billId && !buys(viewer.role)) return { ok: false, reason: 'billed' };
    const of = o.moves.filter((m) => m.receiptId === receiptId);
    if (!of.length) return { ok: true };
    if (of.some((m) => m.kind !== 'in')) return { ok: false, reason: 'touched' };
    const stock = await portOf(tx, 'stock', now), by = { staffId: viewer.staffId, at: now };
    if (stock?.takeOut) {
      const out = await stock.takeOut(tx, { rolls: of.flatMap((m) => m.roll ?? []), supplies: suppliesOf(o, of) }, 'mistake', by);
      if (!out.ok) return { ok: false, reason: 'touched' };
    }
    if ((await (await portOf(tx, 'retail', now))?.shelfUndo?.(tx, of.flatMap((m) => m.shelfMove ?? []), by)) === false) throw new Refusal<UndoGoodsResult>({ ok: false, reason: 'touched' });
    await tx.buyMove.createMany({ data: of.map((m) => ({ lineId: m.lineId, receiptId, kind: 'in', count: -m.count, content: m.content, roll: m.roll, lot: m.lot, correctsId: m.id, staffId: viewer.staffId, at: now })) });
    if (receipt.billId) {
      await tx.buyReceipt.update({ where: { id: receiptId }, data: { billId: null } });
      if (!(await tx.buyReceipt.findFirst({ where: { billId: receipt.billId }, select: { id: true } }))) await tx.buyBill.update({ where: { id: receipt.billId }, data: { orderId: o.id } });
      await emit(tx, 'bill.recorded', receipt.billId, now);
    }
    await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: null, cutShort: false } });
    await audit(tx, { actorId: viewer.staffId, action: 'buy.goods_undone', entity: 'buy_order', entityId: o.id, after: { number, supplierId: o.supplierId, rolls: of.filter((m) => m.roll !== null).length } });
    return { ok: true };
  }));
}

/** The same of the products, as their shelf is told: in the branch the order is for, each with the movement that brought it. */
function productsOf(o: Purchase, moves: readonly Pick<Move, 'lineId' | 'receiptId' | 'count' | 'content'>[]): ShelfGoods<{ came: string | null }> {
  return {
    branchId: o.branchId, ref: purchaseNumber(o.number),
    sizes: moves.flatMap((m) => {
      const line = o.lines.find((l) => l.id === m.lineId);
      const came = o.moves.find((x) => x.kind === 'in' && x.lineId === m.lineId && x.receiptId === m.receiptId);
      return line?.kind === 'goods' && line.stockId && m.content !== null ? [{ sizeId: line.stockId, quantity: Math.abs(m.count) * m.content, came: came?.shelfMove ?? null }] : [];
    }),
  };
}

/** What these rows are of the stock's supplies: those that were received while it worked say what each held. */
function suppliesOf(o: Purchase, moves: readonly Pick<Move, 'lineId' | 'count' | 'content'>[]): { supplyId: string; quantity: number }[] {
  return moves.flatMap((m) => {
    const line = o.lines.find((l) => l.id === m.lineId);
    return line?.kind === 'supply' && line.stockId && m.content !== null ? [{ supplyId: line.stockId, quantity: Math.abs(m.count) * m.content }] : [];
  });
}

/* ---------- what goes back, or is kept for less ---------- */

export interface ReturnPage {
  number: number;
  state: PurchaseState;
  cutShort: boolean;
  supplier: Name;
  line: Name & { id: string; kind: LineKind; studio: StockGood['studio']; unit: LineUnit; counted: SupplyUnit | null; content: number | null };
  /** Its rolls that are still the shop's, with what is left of each: nothing of one that was cut up. Empty when nobody knows them by number */
  rolls: { roll: number; lot: string | null; cm: number; leftCm: number }[];
  /** How many of it the shop has */
  kept: number;
  /** When another one is expected, unless the owner says otherwise */
  expectedOn: Day;
  today: Day;
}

/** The rolls of a line that didn't go back. */
const rollsOf = (o: Purchase, lineId: string): Move[] => {
  const gone = new Set(o.moves.flatMap((m) => (m.roll !== null && (m.kind === 'back' || m.kind === 'swap') ? [m.roll] : [])));
  return o.moves.filter((m) => m.lineId === lineId && m.kind === 'in' && m.roll !== null && !gone.has(m.roll));
};

export async function returnPage(viewer: Viewer, number: number, lineId: string, now: Date = new Date()): Promise<ReturnPage | null> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const o = await loadOrder(tx, number);
    const line = o?.lines.find((l) => l.id === lineId);
    if (!o || !line || !keptOf(line, o.moves)) return null;
    const { stock, of: goods } = await listsOf(tx, now);
    const rolls = rollsOf(o, lineId);
    const left = (await stock?.rollsNow?.(tx, rolls.flatMap((m) => m.roll ?? []))) ?? null;
    const today = riyadhDay(now);
    return {
      number, state: o.state, cutShort: o.cutShort, supplier: o.supplier,
      line: { id: line.id, kind: line.kind, nameAr: line.nameAr, nameEn: line.nameEn, studio: goods.get(line.stockId ?? '')?.studio ?? null, unit: line.unit, counted: goods.get(line.stockId ?? '')?.unit ?? null, content: line.content },
      rolls: left ? rolls.flatMap((m) => (m.roll === null ? [] : [{ roll: m.roll, lot: m.lot, cm: m.content ?? 0, leftCm: left.get(m.roll)?.leftCm ?? 0 }])) : [],
      kept: keptOf(line, o.moves), expectedOn: isOnTheWay(o.state) && o.expectedOn > today ? o.expectedOn : addDays(today, EXPECTED_DAYS), today,
    };
  });
}

export interface ReturnInput {
  lineId: string;
  /** The rolls' numbers; or how many, of what has none */
  rolls: readonly string[];
  count: string;
  reason: string;
  way: string;
  /** What was agreed off what is kept, with VAT */
  amount: string;
  /** When another one comes */
  expectedOn: string;
}

export type ReturnField = 'rolls' | 'count' | 'reason' | 'way' | 'amount' | 'expectedOn';
/** gone: nothing of a roll is left, or there are fewer than that in the stock or on the shelf now; tooMany: more than came and stayed; ended: no other one comes of an order that ended; past: before today */
export type ReturnProblem = 'required' | 'invalid' | 'gone' | 'tooMany' | 'ended' | 'past';
type Returned = { ok: true; count: number };
export type ReturnResult = Returned | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Partial<Record<ReturnField, ReturnProblem>> } | SavedBefore<Returned>;

interface Row {
  receiptId: string;
  count: number;
  content: number | null;
  roll: number | null;
  lot: string | null;
  amount: number | null;
}

/** Records what goes back to the supplier, or is kept for less, of one line. Goods that go leave the stock at once. */
export async function returnGoods(viewer: Viewer, number: number, input: ReturnInput, send: Send | null = null): Promise<ReturnResult> {
  assertBuys(viewer);
  const now = new Date();
  const today = riyadhDay(now);
  return saveOnce(viewer.tenantId, send, `buy.back:${number}`, async (tx): Promise<Returned | Extract<ReturnResult, { ok: false; reason: 'notFound' | 'invalid' }>> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    const line = o?.lines.find((l) => l.id === input.lineId);
    if (!o || !line || !keptOf(line, o.moves)) return { ok: false, reason: 'notFound' };
    const problems: Partial<Record<ReturnField, ReturnProblem>> = {};
    const way: ReturnWay | null = isReturnWay(input.way) ? input.way : null;
    const reason: ReturnReason | null = isReturnReason(input.reason) ? input.reason : null;
    if (!way) problems.way = 'required';
    if (!reason) problems.reason = 'required';
    // The rest of an ended order won't come, and so nor would another one in place of this.
    if (way === 'swap' && o.cutShort) problems.way = 'ended';
    if (way === 'swap') {
      if (!isDay(input.expectedOn)) problems.expectedOn = 'required';
      else if (input.expectedOn < today) problems.expectedOn = 'past';
      else if (daysBetween(today, input.expectedOn) > EXPECTED_MAX_DAYS) problems.expectedOn = 'invalid';
    }
    const stock = await portOf(tx, 'stock', now);
    const known = stock?.rollsNow ? rollsOf(o, line.id) : [];
    const rows: Row[] = [];
    if (known.length) {
      const chosen = known.filter((m) => m.roll !== null && input.rolls.includes(String(m.roll)));
      if (!chosen.length) problems.rolls = input.rolls.length ? 'gone' : 'required';
      const left = await stock?.rollsNow?.(tx, chosen.flatMap((m) => m.roll ?? []));
      if (way !== 'less' && chosen.some((m) => !left?.get(m.roll ?? 0)?.leftCm)) problems.rolls = 'gone';
      rows.push(...chosen.map((m) => ({ receiptId: m.receiptId, count: -1, content: left?.get(m.roll ?? 0)?.leftCm ?? null, roll: m.roll, lot: m.lot, amount: null })));
    } else {
      let count = parseCount(input.count);
      if (!count) problems.count = input.count.trim() ? 'invalid' : 'required';
      else if (count > keptOf(line, o.moves)) problems.count = 'tooMany';
      // Of what came last first: it is what the shop still has.
      for (const r of [...o.receipts].reverse()) {
        if (!count || problems.count) break;
        const here = o.moves.filter((m) => m.receiptId === r.id && m.lineId === line.id);
        const part = Math.min(count, here.reduce((sum, m) => sum + (m.kind === 'less' ? 0 : m.count), 0));
        if (part <= 0) continue;
        count -= part;
        rows.push({ receiptId: r.id, count: -part, content: here.find((m) => m.kind === 'in')?.content ?? null, roll: null, lot: null, amount: null });
      }
      // What a product costs is worked out by delivery, so what was agreed is shared between those they came with; of the rest, the last one has it.
      if (way === 'less' && line.kind !== 'goods') rows.splice(1);
    }
    const parts = rows.map((r) => (r.roll === null ? -r.count : 1));
    if (way === 'less') {
      for (const r of rows) [r.count, r.content] = [0, null];
      const amount = parseRiyals(input.amount);
      const worth = line.price === null ? TOTAL_MAX : (line.price + vatOn(line.price, o.vatPercent)) * (known.length ? rows.length : (parseCount(input.count) ?? 0));
      if (!input.amount.trim()) problems.amount = 'required';
      else if (!amount || amount < rows.length) problems.amount = 'invalid';
      else if (amount > worth) problems.amount = 'tooMany';
      else shares(amount, parts).forEach((part, i) => { const row = rows[i]; if (row) row.amount = part; });
      // Nothing of a very small one is left for a few of many.
      if (amount) rows.splice(0, rows.length, ...rows.filter((r) => r.amount !== 0));
    }
    if (!way || !reason || Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };

    const gone = rows.map((r) => ({ ...r, lineId: line.id })), by = { staffId: viewer.staffId, at: now };
    if (way !== 'less' && line.kind === 'goods') {
      if ((await (await portOf(tx, 'retail', now))?.shelfOut?.(tx, productsOf(o, gone), by)) === false) return { ok: false, reason: 'invalid', problems: { count: 'gone' } };
    } else if (way !== 'less' && stock?.takeOut) {
      const out = await stock.takeOut(tx, { rolls: rows.flatMap((r) => r.roll ?? []), supplies: suppliesOf(o, gone) }, 'returned', by);
      if (!out.ok) return { ok: false, reason: 'invalid', problems: out.roll === null ? { count: 'gone' } : { rolls: 'gone' } };
    }
    await tx.buyMove.createMany({ data: rows.map((r) => ({ ...r, lineId: line.id, kind: way, reason, ...by })) });
    if (way === 'swap') await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: null, expectedOn: dateOf(input.expectedOn) } });
    if (way === 'less') await reprice(tx, o, { ...o, moves: [...o.moves, ...rows.map((r, i) => ({ ...r, id: `new ${i}`, lineId: line.id, kind: 'less' as const, reason, shelfMove: null, correctsId: null, at: now, staff: null }))] });
    const count = rows.reduce((sum, r) => sum - r.count, 0);
    await audit(tx, {
      actorId: viewer.staffId, action: 'buy.goods_back', entity: 'buy_order', entityId: o.id,
      after: { number, supplierId: o.supplierId, way, reason, count: way === 'less' ? rows.length : count, nameAr: line.nameAr, nameEn: line.nameEn, amount: way === 'less' ? rows.reduce((sum, r) => sum + (r.amount ?? 0), 0) : null },
    });
    return { ok: true, count };
  });
}

/** It didn't go back after all, or nothing was agreed off it: an opposite row says so, and what left the stock is in it again. */
export async function undoReturn(viewer: Viewer, number: number, moveId: string, now: Date = new Date()): Promise<{ ok: true } | { ok: false; reason: 'notFound' }> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true } | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'buy', now);
    const o = await lockPurchase(tx, number);
    const move = o?.moves.find((m) => m.id === moveId && m.kind !== 'in');
    if (!o || !move) return { ok: false, reason: 'notFound' };
    const stock = await portOf(tx, 'stock', now);
    const by = { staffId: viewer.staffId, at: now };
    const products = productsOf(o, [move]);
    if (move.kind !== 'less' && products.sizes.length) await (await portOf(tx, 'retail', now))?.shelfBack?.(tx, { ...products, wentAt: move.at }, by);
    else if (move.kind !== 'less') await stock?.putBack?.(tx, { rolls: move.roll !== null && move.content ? [{ number: move.roll, cm: move.content }] : [], supplies: move.roll === null ? suppliesOf(o, [move]) : [] }, by);
    await tx.buyMove.create({
      data: { lineId: move.lineId, receiptId: move.receiptId, kind: move.kind, count: -move.count, content: move.content, roll: move.roll, lot: move.lot, reason: move.reason, amount: move.amount === null ? null : -move.amount, correctsId: move.id, ...by },
    });
    const moves = o.moves.filter((m) => m.id !== move.id);
    // A reduction agreed after some went back was for the others alone: with them here again it is theirs too.
    await reprice(tx, o, { ...o, moves });
    // Another one was to come in its place: when that was all, the order is over again.
    if (move.kind === 'swap' && !o.doneAt && !o.cancelledAt && isComplete(o.lines, moves)) await tx.buyOrder.update({ where: { id: o.id }, data: { doneAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'buy.goods_kept', entity: 'buy_order', entityId: o.id, after: { number, supplierId: o.supplierId, way: move.kind, roll: move.roll } });
    return { ok: true };
  });
}
