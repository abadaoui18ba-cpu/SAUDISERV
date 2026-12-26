/**
 * A purchase order (decisions 432 and 434): what is ordered, by what it is sold by, at a price before
 * VAT; what came of it and what went back; and where it stands. Quantities follow the stock's: a roll in
 * whole centimetres, a supply in thousandths of its unit.
 */
import type { SupplyUnit } from '../../amounts';
import type { Day } from '../../calendar';
import { toLatinDigits } from '../../phone';

/** A cloth or a supply of the stock's lists, a size of something the shop sells beside its thobes, or anything else it buys. */
export const LINE_KINDS = ['cloth', 'supply', 'goods', 'other'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

/** What things are sold by. A pack is a bag, a box or a carton. */
export const LINE_UNITS = ['roll', 'pack', 'piece', 'metre', 'spool'] as const;
export type LineUnit = (typeof LINE_UNITS)[number];

export function isLineUnit(value: unknown): value is LineUnit {
  return typeof value === 'string' && (LINE_UNITS as readonly string[]).includes(value);
}

/** What a thing may be sold by: cloth by the roll; a supply or a product by its own unit, or by what holds several of them. */
export function unitsFor(kind: LineKind, counted: SupplyUnit | null): readonly LineUnit[] {
  if (kind === 'cloth') return ['roll'];
  if (kind === 'other' || !counted) return LINE_UNITS;
  return counted === 'metre' ? ['metre', 'roll', 'pack'] : [counted, 'pack'];
}

/** Whether one of them holds several of what the shop counts, so that how many has to be said. */
export function holdsSeveral(kind: LineKind, unit: LineUnit, counted: SupplyUnit | null): boolean {
  return kind === 'cloth' || (kind !== 'other' && unit !== counted);
}

/** One of a supply's or a product's own unit, in thousandths. */
export const ONE = 1000;

export const LINES_MAX = 40;
export const COUNT_MAX = 100_000;
/** The most an order, an invoice or a payment may come to: ten million riyals. */
export const TOTAL_MAX = 1_000_000_000;
/** Rolls and packs of one line that are received at once. */
export const ROLLS_AT_ONCE = 60;
/** Days ahead that goods may be expected. */
export const EXPECTED_MAX_DAYS = 365;
/** What an order is expected in unless its supplier usually takes longer. */
export const EXPECTED_DAYS = 3;
export const PURCHASE_NOTE_MAX = 300;

/** A whole number of rolls or packs, typed; null when it isn't one. */
export function parseCount(typed: string): number | null {
  const digits = toLatinDigits(typed).trim();
  if (!/^\d{1,6}$/.test(digits)) return null;
  const n = Number(digits);
  return n <= COUNT_MAX ? n : null;
}

/* ------------------------------------------------------------------ Money */

export interface OrderTotals {
  /** Before VAT, the VAT, and both, halalas */
  net: number;
  vat: number;
  total: number;
  /** Lines nobody knows the price of yet: they aren't in it */
  unpriced: number;
}

export const vatOn = (net: number, percent: number): number => Math.round((net * percent) / 100);

export function totalsOf(lines: readonly { count: number; price: number | null }[], vatPercent: number): OrderTotals {
  const net = lines.reduce((sum, l) => sum + l.count * (l.price ?? 0), 0);
  const vat = vatOn(net, vatPercent);
  return { net, vat, total: net + vat, unpriced: lines.filter((l) => l.price === null).length };
}

/* ------------------------------------------------------------------ Where it stands */

export const PURCHASE_STATES = ['draft', 'sent', 'part', 'done', 'cancelled'] as const;
export type PurchaseState = (typeof PURCHASE_STATES)[number];

/** `arrived`: something of it is in the shop. */
export function stateOf(order: { sent: boolean; done: boolean; cancelled: boolean }, arrived: boolean): PurchaseState {
  if (order.cancelled) return 'cancelled';
  if (order.done) return 'done';
  if (arrived) return 'part';
  return order.sent ? 'sent' : 'draft';
}

/** On its way to the shop: what is still to come of it counts for the stock. */
export function isOnTheWay(state: PurchaseState): boolean {
  return state === 'sent' || state === 'part';
}

export function isLate(state: PurchaseState, expectedOn: Day, today: Day): boolean {
  return isOnTheWay(state) && expectedOn < today;
}

/* ------------------------------------------------------------------ What came, and what went back */

/** Came in; went back for its value, or for another one; is kept for less. */
export const GOODS_KINDS = ['in', 'back', 'swap', 'less'] as const;
export type GoodsKind = (typeof GOODS_KINDS)[number];

/** Why goods go back, or are kept for less. */
export const RETURN_REASONS = ['colour', 'flaw', 'short', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export function isReturnReason(value: unknown): value is ReturnReason {
  return typeof value === 'string' && (RETURN_REASONS as readonly string[]).includes(value);
}

/** What the shop gets for it: its value taken off, another one in its place, or a lower price for what it keeps. */
export const RETURN_WAYS = ['back', 'swap', 'less'] as const;
export type ReturnWay = (typeof RETURN_WAYS)[number];

export function isReturnWay(value: unknown): value is ReturnWay {
  return typeof value === 'string' && (RETURN_WAYS as readonly string[]).includes(value);
}

/** The rows that stand: one recorded by mistake is taken back by another, and the two say nothing together. */
export function standing<M extends { id: string; correctsId: string | null }>(moves: readonly M[]): M[] {
  const takenBack = new Set(moves.flatMap((m) => m.correctsId ?? []));
  return moves.filter((m) => m.correctsId === null && !takenBack.has(m.id));
}

/** A row of what came or went (buy_moves), of those that stand. */
export interface GoodsMove {
  lineId: string;
  receiptId: string;
  kind: GoodsKind;
  /** More than nothing in, less than nothing when it went */
  count: number;
  /** What each held as it was measured, or what was left of the roll that went; null as it was ordered */
  content: number | null;
  roll: number | null;
  reason: ReturnReason | null;
  /** For what is kept for less: the reduction, with VAT */
  amount: number | null;
}

/** What the rules need to know of a line. */
export interface GoodsLine {
  id: string;
  count: number;
  content: number | null;
  price: number | null;
}

/** An order with what came of it. */
export interface GoodsOrder {
  lines: readonly GoodsLine[];
  moves: readonly GoodsMove[];
  vatPercent: number;
  /** The rest of it won't come */
  cutShort: boolean;
}

const add = (moves: readonly GoodsMove[], kinds: readonly GoodsKind[]): number => moves.reduce((sum, m) => (kinds.includes(m.kind) ? sum + m.count : sum), 0);
const ofLine = (line: { id: string }, moves: readonly GoodsMove[]): GoodsMove[] => moves.filter((m) => m.lineId === line.id);

/** What of a line was still to come when its order ended, or is now. What went back for its value isn't sent again; what is to be replaced is. */
export function toCome(line: { id: string; count: number }, moves: readonly GoodsMove[]): number {
  return Math.max(0, line.count - add(ofLine(line, moves), ['in', 'swap']));
}

/** What of a line the shop has. */
export function keptOf(line: { id: string }, moves: readonly GoodsMove[]): number {
  return add(ofLine(line, moves), ['in', 'back', 'swap']);
}

/** Everything came. */
export function isComplete(lines: readonly { id: string; count: number }[], moves: readonly GoodsMove[]): boolean {
  return lines.every((l) => toCome(l, moves) === 0);
}

/** A roll that went back is worth the part of it that was left; anything else, the whole of it. */
function wentPart(move: GoodsMove, line: GoodsLine, moves: readonly GoodsMove[]): number {
  if (move.roll === null || move.content === null) return 1;
  const came = moves.find((m) => m.kind === 'in' && m.roll === move.roll)?.content ?? line.content;
  return came ? Math.min(1, move.content / came) : 1;
}

export interface GoodsValue {
  /** What their invoices should come to, with VAT: the goods at the order's prices, less what went back and the reductions agreed */
  total: number;
  /** Of that, what was taken off: a credit note says it, or the invoice does */
  off: number;
  /** Something of it has no price: the value says less than it is */
  unpriced: boolean;
}

/**
 * What the goods of these deliveries are worth to their supplier. A roll to be replaced stays in it, since
 * its invoice stands and the one in its place comes without one, unless the order ended without it.
 */
export function valueOf(order: GoodsOrder, receipts: ReadonlySet<string>): GoodsValue {
  let net = 0;
  let gone = 0;
  let less = 0;
  let unpriced = false;
  for (const line of order.lines) {
    const of = ofLine(line, order.moves).filter((m) => receipts.has(m.receiptId));
    const price = line.price ?? 0;
    if (line.price === null && of.length) unpriced = true;
    for (const m of of) {
      less += m.amount ?? 0;
      if (m.kind === 'in') net += m.count * price;
      if (m.kind === 'back') gone += Math.round(-m.count * price * wentPart(m, line, of));
    }
    if (order.cutShort) gone += Math.min(toCome(line, order.moves), -add(of, ['swap'])) * price;
  }
  const total = net - gone;
  const withVat = total + vatOn(total, order.vatPercent);
  return { total: withVat - less, off: net + vatOn(net, order.vatPercent) - withVat + less, unpriced };
}

/** A difference of less than a riyal is rounding. */
export const GAP_SHOWN = 100;

/** How much more (or less) a supplier asks for than its goods come to; null when it isn't worth a word. */
export function gapOf(billed: number, value: GoodsValue): number | null {
  const gap = billed - value.total;
  return value.unpriced || Math.abs(gap) < GAP_SHOWN ? null : gap;
}

export interface Shortage {
  cm: number;
  /** What the missing length costs at the roll's own price, with VAT; null without a price */
  worth: number | null;
}

/** Rolls that came shorter than they were ordered, by a metre or more in all, and that nothing was agreed about yet. */
export function shortageOf(line: GoodsLine, moves: readonly GoodsMove[], vatPercent: number): Shortage | null {
  const ordered = line.content;
  if (ordered === null) return null;
  const of = ofLine(line, moves);
  if (of.some((m) => m.kind === 'less' && m.reason === 'short' && m.roll === null)) return null;
  const settled = new Set(of.flatMap((m) => (m.kind !== 'in' && m.roll !== null && (m.kind !== 'less' || m.reason === 'short') ? [m.roll] : [])));
  const cm = of.reduce((sum, m) => (m.kind === 'in' && m.content !== null && !(m.roll !== null && settled.has(m.roll)) ? sum + (ordered - m.content) * m.count : sum), 0);
  if (cm < 100) return null;
  const net = line.price === null ? null : Math.round((line.price * cm) / ordered);
  return { cm, worth: net === null ? null : net + vatOn(net, vatPercent) };
}

/**
 * What one of a line costs the shop: the VAT is in it when the shop can't take it off its own. `less`: what
 * was agreed off a roll kept for less, with VAT.
 */
export function costOf(price: number | null, vatPercent: number, takesVatOff: boolean, less = 0): number | null {
  if (price === null) return null;
  return Math.max(0, (takesVatOff ? price : price + vatOn(price, vatPercent)) - lessOf(less, vatPercent, takesVatOff));
}

/** What a reduction, agreed with VAT, takes off what something costs the shop. */
export function lessOf(less: number, vatPercent: number, takesVatOff: boolean): number {
  return takesVatOff ? Math.round((less * 100) / (100 + vatPercent)) : less;
}

/** An amount shared between parts by how many are in each, to the halala: 100 between three of one is 34, 33 and 33. */
export function shares(amount: number, parts: readonly number[]): number[] {
  const all = parts.reduce((sum, p) => sum + p, 0);
  const each = parts.map((p) => (all > 0 ? Math.floor((amount * p) / all) : 0));
  const over = amount - each.reduce((sum, e) => sum + e, 0);
  return each.map((e, i) => (i < over ? e + 1 : e));
}
