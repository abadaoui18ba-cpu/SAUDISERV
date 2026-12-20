/**
 * The dashboard's rules (V.dashboard in prototype/views.js, insights() in prototype/pro.js and
 * mbHome in prototype/mobile.js): the day's figures, what needs attention and the suggestions,
 * all from the shop's own data. They are plain rules, and the screens call them suggestions, not
 * AI (brief section 8).
 */
import { addDays, daysBetween, riyadhTime, weekdayOf, type Day } from './calendar';
import type { OrderState } from './order';
import { loadDays, WORK_STAGES, type WorkStage } from './production';

/** An order as the dashboard reads it: one not cancelled and not handed over yet. */
export interface OpenOrder {
  number: number;
  promisedOn: Day;
  state: OrderState;
  /** Pieces in it */
  pieces: number;
  /** Still to pay */
  balance: number;
}

const isOpen = (o: OpenOrder) => o.state !== 'cancelled' && o.state !== 'delivered';

export interface DayFigures {
  /** Open orders, and their pieces not ready yet */
  open: { orders: number; pieces: number };
  /** Promised today and not ready yet */
  dueToday: number;
  late: number;
  atRisk: number;
  /** Ready to collect, and what is still to pay on them */
  ready: { orders: number; toCollect: number };
}

/** The prototype's figures: open, due today, late (rule 7) and ready to collect. */
export function dayFigures(orders: readonly OpenOrder[], today: Day): DayFigures {
  const open = orders.filter(isOpen);
  const ready = open.filter((o) => o.state === 'ready');
  return {
    open: { orders: open.length, pieces: open.filter((o) => o.state !== 'ready').reduce((sum, o) => sum + o.pieces, 0) },
    dueToday: open.filter((o) => o.promisedOn === today && o.state !== 'ready').length,
    late: open.filter((o) => o.state === 'late').length,
    atRisk: open.filter((o) => o.state === 'atRisk').length,
    ready: { orders: ready.length, toCollect: ready.reduce((sum, o) => sum + Math.max(0, o.balance), 0) },
  };
}

/** A ready order still on the rack this many days after its promised date needs a call. */
export const UNCOLLECTED_AFTER_DAYS = 3;

export type AttentionReason = 'late' | 'atRisk' | 'uncollected';

const byPromised = (a: OpenOrder, b: OpenOrder) => (a.promisedOn < b.promisedOn ? -1 : a.promisedOn > b.promisedOn ? 1 : a.number - b.number);

/**
 * "Needs attention": the late orders, then those at risk (rule 7), then the ready ones not
 * collected more than three days after their promised date; each group the earliest promised first.
 */
export function needsAttention<O extends OpenOrder>(orders: readonly O[], today: Day): { order: O; reason: AttentionReason }[] {
  const open = orders.filter(isOpen);
  const group = (reason: AttentionReason, keep: (o: O) => boolean) =>
    open
      .filter(keep)
      .sort(byPromised)
      .map((order) => ({ order, reason }));
  return [
    ...group('late', (o) => o.state === 'late'),
    ...group('atRisk', (o) => o.state === 'atRisk'),
    ...group('uncollected', (o) => o.state === 'ready' && daysBetween(o.promisedOn, today) > UNCOLLECTED_AFTER_DAYS),
  ];
}

/* ---------- sales by week ---------- */

/** The Saturday a day's week starts on (the Saudi week, calendar.ts WEEK). */
export function weekStart(day: Day): Day {
  return addDays(day, -((weekdayOf(day) + 1) % 7));
}

/** Weeks the dashboard's sales chart shows, this one included. */
export const SALES_WEEKS = 12;

/** Sales per week, the oldest first, ending with this week so far; days outside them are left out. */
export function weeklySales(days: readonly { day: Day; amount: number }[], today: Day, weeks = SALES_WEEKS): { start: Day; amount: number }[] {
  const current = weekStart(today);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(current, -7 * (weeks - 1 - i)));
  const totals = new Map(starts.map((start) => [start, 0]));
  for (const d of days) {
    const start = weekStart(d.day);
    const total = totals.get(start);
    if (total !== undefined && d.day <= today) totals.set(start, total + d.amount);
  }
  return starts.map((start) => ({ start, amount: totals.get(start) ?? 0 }));
}

/** An axis from zero in round steps (1, 2 or 5 times a power of ten) that reaches the top in at most `steps` steps. */
export function axisTicks(top: number, steps = 5): number[] {
  if (!(top > 0)) return [0];
  const raw = top / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw * (1 - 1e-9)) ?? 10 * power;
  const count = Math.ceil(top / step - 1e-9);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
}

/* ---------- suggestions ---------- */

/** More than four days of work at a stage, while a colleague of the same stage has less than two (insights() in pro.js). */
export const OVERLOAD = { busyDays: 4, freeDays: 2 } as const;

export interface StageWorker {
  id: string;
  stage: WorkStage;
  /** Pieces at the stage assigned to them now */
  pieces: number;
  /** Pieces a day; none means the shop hasn't said */
  capacity: number | null;
  active: boolean;
}

export interface AssignedPiece {
  itemId: string;
  orderNumber: number;
  stage: WorkStage;
  assigneeId: string;
  quantity: number;
  promisedOn: Day;
}

export interface Overload<W extends StageWorker = StageWorker> {
  stage: WorkStage;
  busy: W;
  free: W;
  /** Working days the busy worker's pieces take */
  days: number;
  move: AssignedPiece;
}

const daysOfWork = (w: StageWorker) => w.pieces / (w.capacity ?? 1);

/**
 * At each stage, the worker with the most days of work against the one with the fewest, among
 * the active ones with a daily capacity: when one has too much and the other little, moving one
 * of the busy worker's pieces evens the load. The piece is the biggest that still leaves the other
 * with fewer pieces than the busy one, the earliest promised among equals.
 */
export function overloads<W extends StageWorker>(workers: readonly W[], pieces: readonly AssignedPiece[]): Overload<W>[] {
  const found: Overload<W>[] = [];
  for (const stage of WORK_STAGES) {
    const here = workers.filter((w) => w.stage === stage && w.active && (w.capacity ?? 0) > 0).sort((a, b) => daysOfWork(b) - daysOfWork(a));
    const busy = here[0];
    const free = here[here.length - 1];
    if (!busy || !free || busy === free) continue;
    const busyCapacity = busy.capacity ?? 0;
    const freeCapacity = free.capacity ?? 0;
    if (busy.pieces <= busyCapacity * OVERLOAD.busyDays || free.pieces >= freeCapacity * OVERLOAD.freeDays) continue;
    const [move] = pieces
      .filter((p) => p.stage === stage && p.assigneeId === busy.id && free.pieces + p.quantity <= busy.pieces - p.quantity)
      .sort((a, b) => b.quantity - a.quantity || (a.promisedOn < b.promisedOn ? -1 : a.promisedOn > b.promisedOn ? 1 : a.orderNumber - b.orderNumber));
    if (move) found.push({ stage, busy, free, days: loadDays(busy.pieces, busyCapacity), move });
  }
  return found;
}

/** A design sent for approval this long ago without an answer is worth a reminder. */
export const DESIGN_WAIT_HOURS = 24;

export function waitsForCustomer(sentAt: Date, now: Date): boolean {
  return now.getTime() - sentAt.getTime() >= DESIGN_WAIT_HOURS * 60 * 60 * 1000;
}

/** A design not approved yet counts as in progress while it changed within this many days; an older draft is left alone. */
export const DESIGN_ACTIVE_DAYS = 30;

/** Failed messages from this many days back are worth a look in the outbox. */
export const FAILED_MESSAGE_DAYS = 7;

/** The season notice shows from this many days before Ramadan (the prototype's countdown). */
export const SEASON_NOTICE_DAYS = 120;

/** A Ramadan, from the table of Hijri dates: its first day and Eid al-Fitr's (1 Shawwal). */
export interface Ramadan {
  starts: Day;
  eid: Day;
}

export type SeasonNotice = { kind: 'ramadan' | 'eid'; days: number };

/** Ramadan is n days away (under 120), or, once it has begun, Eid al-Fitr is. */
export function seasonNotice(today: Day, ramadan: Ramadan | null): SeasonNotice | null {
  if (!ramadan) return null;
  const toStart = daysBetween(today, ramadan.starts);
  if (toStart > 0) return toStart < SEASON_NOTICE_DAYS ? { kind: 'ramadan', days: toStart } : null;
  const toEid = daysBetween(today, ramadan.eid);
  return toEid > 0 ? { kind: 'eid', days: toEid } : null;
}

export type Greeting = 'morning' | 'afternoon' | 'evening';

/** The greeting by the time in Riyadh: morning until noon, afternoon until five, then evening (Arabic says مساء for both). */
export function greetingAt(now: Date): Greeting {
  const time = riyadhTime(now);
  return time < '12:00' ? 'morning' : time < '17:00' ? 'afternoon' : 'evening';
}
