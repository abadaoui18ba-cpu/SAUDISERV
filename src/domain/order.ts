/**
 * Orders (brief section 5, rules 5 to 7 and 9): what an order is, what it costs, the deposit,
 * the promised date the counter is offered, the pickup code, the stages each piece goes
 * through, and when an order is late or at risk.
 *
 * Prototype: wizPrice and suggest (app.js); TYPE, STG, stagesFor, isLate, atRisk and status
 * (core.js); dzOrder (studio.js).
 */
import { addDays, addWorkDays, daysBetween, riyadhMoment, weekdayOf, type Day, type Weekday } from './calendar';
import { type DesignOptions } from './catalog';
import { toLatinDigits } from './phone';
import type { OrderSettings } from './settings';

// ---------------------------------------------------------------------------
// Numbers

/** A-1049: the order's number in the shop. */
export function orderNumber(n: number): string {
  return `A-${n}`;
}

/** A purchase order's number, as the shop and the supplier say it: PO-12. */
export function purchaseNumber(n: number): string {
  return `PO-${n}`;
}

/** A new shop's first order is A-1001. */
export const FIRST_ORDER_NUMBER = 1001;

/** An order number as typed to find it: "A-1049", "a1049", "1049", in Latin or Arabic digits. */
export function parseOrderNumber(typed: string): number | null {
  const text = toLatinDigits(typed).trim().replace(/^[aA]\s*-?\s*/, '');
  return /^\d{1,9}$/.test(text) ? Number(text) : null;
}

// ---------------------------------------------------------------------------
// What is ordered

/** The order types of the prototype (TYPE in core.js). */
export const ORDER_TYPES = ['new', 'alteration', 'rework', 'bulk'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export type GarmentKind = 'thobe' | 'kid_thobe' | 'alteration' | 'other';

/**
 * Where an order's piece comes from (rule 5): an approved design, a garment of the catalog
 * (other garments and alterations), or an earlier order made again at no charge.
 */
export type OrderSource = 'design' | 'garment' | 'rework';

/** Twenty pieces or more is a bulk order (rule 5). */
export const BULK_PIECES = 20;

/** The most pieces one order takes. */
export const QUANTITY_MAX = 500;

/**
 * The code of the garment that stands for what is sold at the counter (decision 491). A line of an order names
 * one of the shop's garments, and nobody makes these: it is in no list, and the line has the name of what was sold.
 */
export const COUNTER_GARMENT = 'counter';

/** The type follows from what is ordered: rework, an alteration, or new (bulk from 20 pieces). */
export function orderType(source: OrderSource, garmentKind: GarmentKind, pieces: number): OrderType {
  if (source === 'rework') return 'rework';
  if (garmentKind === 'alteration') return 'alteration';
  return pieces >= BULK_PIECES ? 'bulk' : 'new';
}

/**
 * Thobes are designed and approved in the studio before they are made (rule 4: the workshop
 * never cuts an unapproved design), so a thobe is ordered from its design. Other garments and
 * alterations are ordered directly.
 */
export function orderedDirectly(kind: GarmentKind): boolean {
  return kind === 'alteration' || kind === 'other';
}

/** An alteration or a rework needs to say what to change; an order without a design may. */
export const NOTE_MAX = 500;
export function needsNote(source: OrderSource, kind: GarmentKind): boolean {
  return source === 'rework' || kind === 'alteration';
}

/** Where the shop's driver takes the order (an address or directions). */
export const DELIVERY_NOTE_MAX = 200;
/** What a customer's own cloth is, in the words of whoever took it in. */
export const OWN_CLOTH_MAX = 120;

/** Why an order was cancelled. */
export const CANCEL_REASON_MAX = 200;

// ---------------------------------------------------------------------------
// Price (rules 5 and 10)

export interface ItemPriceInput {
  /** The garment's or the approved design's price, halalas, VAT included */
  base: number;
  /** Prices of the add-ons chosen */
  addOns: readonly number[];
  quantity: number;
  rush: boolean;
  rushPercent: number;
  /** Rework is free (rule 5) */
  free: boolean;
}

export interface ItemPrice {
  /** One piece, add-ons and rush included */
  unit: number;
  /** All pieces */
  total: number;
}

/**
 * One line of an order (wizPrice): the price with its add-ons; rush adds its share, rounded to
 * the riyal; times the quantity. Rework costs nothing.
 */
export function itemPrice(input: ItemPriceInput): ItemPrice {
  if (input.free) return { unit: 0, total: 0 };
  const plain = input.base + input.addOns.reduce((sum, p) => sum + p, 0);
  const unit = input.rush ? plain + Math.round((plain * input.rushPercent) / 100 / 100) * 100 : plain;
  return { unit, total: unit * input.quantity };
}

/** The VAT inside a price that includes it: total × 15 / 115 (rule 10), to the halala. */
export const VAT_PERCENT = 15;
export function vatIncluded(total: number): number {
  const vat = (Math.abs(total) * VAT_PERCENT) / (100 + VAT_PERCENT);
  return Math.sign(total) * Math.round(vat);
}

// ---------------------------------------------------------------------------
// Deposit (rule 5, decision 3)

export const PAYMENT_METHODS = ['cash', 'mada', 'bank_transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value);
}

/** The deposit the counter suggests: the shop's share of the total, to the riyal; all of it at 100%. */
export function suggestedDeposit(total: number, percent: number): number {
  if (total <= 0 || percent <= 0) return 0;
  if (percent >= 100) return total;
  return Math.min(total, Math.round((total * percent) / 100 / 100) * 100);
}

/** A deposit is more than nothing and no more than the total. */
export function checkDeposit(amount: number | null, total: number): 'ok' | 'amount' | 'tooMuch' {
  if (amount === null || !Number.isInteger(amount) || amount <= 0) return 'amount';
  return amount > total ? 'tooMuch' : 'ok';
}

// ---------------------------------------------------------------------------
// Promised date (rule 6)

export interface Workload {
  /** Pieces of open orders waiting for or in cutting and sewing */
  queuedPieces: number;
  /** The daily pieces of the shop's tailors together */
  tailorPiecesPerDay: number;
}

/**
 * Working days until a new order is ready (`suggest` in app.js): the garment's working days,
 * plus the workshop's queue with this order in it, in days of the tailors' pieces, times the
 * shop's share; rush takes its share of the days, at least one. Without tailors' daily pieces,
 * the queue can't be counted and only the garment's days are used.
 */
export function suggestedWorkDays(input: {
  garmentDays: number;
  pieces: number;
  rush: boolean;
  load: Workload;
  settings: Pick<OrderSettings, 'queuePercent' | 'rushDaysPercent'>;
}): number {
  const { garmentDays, pieces, rush, load, settings } = input;
  let days = garmentDays;
  if (load.tailorPiecesPerDay > 0) days += Math.ceil(((load.queuedPieces + pieces) * settings.queuePercent) / (load.tailorPiecesPerDay * 100));
  if (rush) days = Math.max(1, Math.ceil((days * settings.rushDaysPercent) / 100));
  return days;
}

/** The day that many working days after today. */
export function promisedDay(today: Day, workDays: number, week: readonly Weekday[]): Day {
  return addWorkDays(today, workDays, week);
}

/** How far ahead an order may be promised. */
export const PROMISE_MAX_DAYS = 365;

/** The counter can always change the date (rule 6): any day from today to a year ahead. */
export function checkPromisedDay(day: Day, today: Day): 'ok' | 'past' | 'far' {
  const ahead = daysBetween(today, day);
  if (ahead < 0) return 'past';
  return ahead > PROMISE_MAX_DAYS ? 'far' : 'ok';
}

// ---------------------------------------------------------------------------
// Fittings

/** The prototype books fittings at 5 pm. */
export const DEFAULT_FITTING_TIME = '17:00';

/**
 * The fitting the counter is offered: two working days before the order would be ready
 * (dzOrder in studio.js), and not before the next working day.
 */
export function suggestedFittingDay(today: Day, readyInWorkDays: number, week: readonly Weekday[]): Day {
  return addWorkDays(today, Math.max(1, readyInWorkDays - 2), week);
}

/**
 * The day an order's page offers for booking its fitting: two working days before the promised
 * date, as at the counter, but not before the next working day and never after the promised date.
 */
export function fittingDayFor(today: Day, promised: Day, week: readonly Weekday[]): Day {
  const next = addWorkDays(today, 1, week);
  if (daysBetween(next, promised) <= 0) return daysBetween(today, promised) >= 0 ? promised : next;
  const works = (d: Day) => week.length === 0 || week.includes(weekdayOf(d));
  let day = promised;
  for (let back = 2; back > 0; ) {
    day = addDays(day, -1);
    if (works(day)) back--;
  }
  return daysBetween(next, day) < 0 ? next : day;
}

/** A fitting is booked ahead, on or before the promised date. */
export function checkFitting(day: Day, time: string, promised: Day, now: Date): 'ok' | 'past' | 'afterPromised' {
  if (riyadhMoment(day, time).getTime() <= now.getTime()) return 'past';
  return daysBetween(promised, day) > 0 ? 'afterPromised' : 'ok';
}

// ---------------------------------------------------------------------------
// Pickup code (rule 9)

/** Four digits, as in the prototype; never starting with 0, so it reads the same everywhere. */
export function pickupCode(randomInt: (min: number, max: number) => number): string {
  return String(randomInt(1000, 10_000));
}

// ---------------------------------------------------------------------------
// Stages (section 5) and states (rule 7)

/** The stages of a piece (STG): Order taken → … → Delivered. */
export const STAGES = ['new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready', 'done'] as const;
export type Stage = (typeof STAGES)[number];

/** Embroidery is a stage only for pieces with embroidery or a monogram (stagesFor). */
export function stagesFor(needsEmbroidery: boolean): Stage[] {
  return STAGES.filter((s) => s !== 'emb' || needsEmbroidery);
}

/** A designed thobe is embroidered when it has a monogram or tone-on-tone embroidery (dzOrder). */
export function designNeedsEmbroidery(spec: { options: Pick<DesignOptions, 'trim'>; monogram: string }): boolean {
  return spec.monogram !== '' || spec.options.trim === 'tone';
}

export interface PieceStage {
  stage: Stage;
  needsEmbroidery: boolean;
}

/** Stages still ahead of a piece, Delivered included. */
export function stagesLeft(piece: PieceStage): number {
  const seq = stagesFor(piece.needsEmbroidery);
  return seq.length - 1 - seq.indexOf(piece.stage);
}

/** How far a piece is, 0 (taken) to 1 (delivered), for the progress bar. */
export function progress(piece: PieceStage): number {
  const seq = stagesFor(piece.needsEmbroidery);
  return seq.indexOf(piece.stage) / (seq.length - 1);
}

/** The piece furthest behind: it decides where the order is. */
export function furthestBehind<P extends PieceStage>(pieces: readonly P[]): P {
  const [first, ...rest] = pieces;
  if (!first) throw new Error('An order has at least one item');
  return rest.reduce((a, b) => (STAGES.indexOf(b.stage) < STAGES.indexOf(a.stage) ? b : a), first);
}

export const ORDER_STATES = ['cancelled', 'delivered', 'ready', 'late', 'atRisk', 'notStarted', 'inProduction'] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/** At risk: due within a day with three or more stages left (rule 7). */
export const AT_RISK = { days: 1, stagesLeft: 3 } as const;

/**
 * The order's state (status in core.js). Late means past the promised date and not ready; at
 * risk means due within a day with three or more stages left (rule 7).
 */
export function orderState(order: { cancelled: boolean; promised: Day; items: readonly PieceStage[] }, today: Day): OrderState {
  if (order.cancelled) return 'cancelled';
  const behind = furthestBehind(order.items);
  if (behind.stage === 'done') return 'delivered';
  if (behind.stage === 'ready') return 'ready';
  const due = daysBetween(today, order.promised);
  if (due < 0) return 'late';
  if (due <= AT_RISK.days && order.items.some((p) => stagesLeft(p) >= AT_RISK.stagesLeft)) return 'atRisk';
  return order.items.every((p) => p.stage === 'new') ? 'notStarted' : 'inProduction';
}

/** The order list's filters (oFilters in views.js), with cancelled orders only under All. */
export const ORDER_FILTERS = ['open', 'late', 'ready', 'delivered', 'all'] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

export function isOrderFilter(value: unknown): value is OrderFilter {
  return typeof value === 'string' && (ORDER_FILTERS as readonly string[]).includes(value);
}

export function inFilter(state: OrderState, filter: OrderFilter): boolean {
  switch (filter) {
    case 'open':
      return state !== 'cancelled' && state !== 'delivered';
    case 'late':
      return state === 'late';
    case 'ready':
      return state === 'ready';
    case 'delivered':
      return state === 'delivered';
    case 'all':
      return true;
  }
}

export const ORDER_SORTS = ['promised', 'newest', 'balance'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];

export function isOrderSort(value: unknown): value is OrderSort {
  return typeof value === 'string' && (ORDER_SORTS as readonly string[]).includes(value);
}

/** An order can be cancelled until its first piece goes to cutting. */
export function canCancel(order: { cancelled: boolean; items: readonly PieceStage[] }): boolean {
  return !order.cancelled && order.items.every((p) => p.stage === 'new');
}
