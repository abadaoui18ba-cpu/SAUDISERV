import 'server-only';
import type { Day } from '@/domain/calendar';
import { isPaymentMethod, type PaymentMethod } from '@/domain/order';
import {
  balanceOf,
  canHandOver,
  checkClose,
  checkCorrection,
  checkPayment,
  closedOn,
  CORRECTION_REASON_MAX,
  correctionLimit,
  drawerDay,
  drawerTotals,
  expectedCash,
  isCorrectable,
  mayCorrect,
  type CloseCheck,
  pickupCodeMatches,
  settle,
  type DrawerTotals,
  type PaymentKind,
} from '@/domain/payment';
import { can, canManageShop, canOpen } from '@/domain/roles';
import { audit } from './audit';
import { isUuid } from './ids';
import { lockOrder } from './locks';
import { emit } from './modules/events';
import { showrooms, type BranchOption } from './orders';
import { orderMessage, refreshOrderMessages, stopOrderMessages } from './messages';
import { saveOnce, type SavedBefore, type Send } from './once';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * Money at the counter (rules 9 and 10): payments after the deposit, handing an order over with
 * its pickup code, and each showroom's daily cash close.
 *
 * The front desk and the driver take payments and hand orders over (PERMS); the cash close is in
 * Finance, which only the owner opens (ROLEV).
 */

function assertPayments(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders') || !can(viewer.role, 'takePayment')) throw new PermissionError('This role does not take payments');
}

function assertHandOver(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders') || !can(viewer.role, 'handOver')) throw new PermissionError('This role does not hand orders over');
}

function assertFinance(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'finance')) throw new PermissionError('This role does not open finance');
}

/** A day as stored in a date column, and back. */
const dateOf = (day: Day) => new Date(`${day}T00:00:00.000Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

async function paidSoFar(tx: TenantDb, orderId: string): Promise<number> {
  const sum = await tx.payment.aggregate({ where: { orderId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

interface PayingOrder {
  id: string;
  number: number;
  branchId: string;
}

/**
 * Records money received for an order: the payment, at the order's showroom (where its cash
 * close counts it), its line on the timeline, and the audit log.
 */
async function receive(tx: TenantDb, viewer: Viewer, order: PayingOrder, payment: { method: PaymentMethod; amount: number; at: Date }): Promise<void> {
  const { method, amount, at } = payment;
  const { id } = await tx.payment.create({ data: { orderId: order.id, branchId: order.branchId, at, kind: 'payment', method, amount, staffId: viewer.staffId }, select: { id: true } });
  await emit(tx, 'payment.recorded', id, at);
  await tx.orderEvent.create({ data: { orderId: order.id, at, kind: 'paid', staffId: viewer.staffId, data: { amount, method } } });
  await audit(tx, { actorId: viewer.staffId, action: 'payment.created', entity: 'order', entityId: order.id, after: { number: order.number, kind: 'payment', method, amount } });
}

/* ---------- payments ---------- */

export type RecordPaymentResult =
  | { ok: true; number: number; balance: number }
  | { ok: false; reason: 'notFound' | 'cancelled' | 'amount' | 'tooMuch' | 'nothingDue' | 'method' }
  | SavedBefore<{ ok: true; number: number; balance: number }>;

/**
 * A payment after the deposit (the prototype's "Record payment"): any amount up to the balance,
 * before the order is handed over or afterwards, to settle what the customer owes. The same form
 * sent again for want of an answer is one payment (`send`, decision 347).
 */
export async function recordPayment(viewer: Viewer, orderId: string, amount: number | null, method: string, send: Send | null = null): Promise<RecordPaymentResult> {
  assertPayments(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  if (!isPaymentMethod(method)) return { ok: false, reason: 'method' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `payment:${orderId}`, async (tx): Promise<RecordPaymentResult> => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, branchId: true, total: true, cancelledAt: true } });
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt) return { ok: false, reason: 'cancelled' };
    const balance = balanceOf(o.total, await paidSoFar(tx, o.id));
    const check = checkPayment(amount, balance);
    if (check !== 'ok' || amount === null) return { ok: false, reason: check === 'ok' ? 'amount' : check };
    await receive(tx, viewer, o, { method, amount, at: now });
    // A "ready" still waiting would ask for the balance before this payment.
    await refreshOrderMessages(tx, viewer.tenantId, o.id, { actorId: viewer.staffId, now });
    return { ok: true, number: o.number, balance: balance - amount };
  });
}

export interface CorrectPaymentInput {
  /** Halalas really received; 0 when nothing was */
  amount: number | null;
  method: string;
  reason: string;
}

type Corrected = { ok: true; number: number; balance: number };

export type CorrectPaymentResult =
  | Corrected
  /** gone: not there, or corrected already; notYours: only the owner can now; same: nothing would change */
  | { ok: false; reason: 'notFound' | 'gone' | 'notYours' | 'reason' | 'amount' | 'method' | 'same' }
  | { ok: false; reason: 'tooMuch'; limit: number }
  | SavedBefore<Corrected>;

/**
 * Corrects a payment recorded wrongly (decision 348). Nothing recorded is ever changed: the opposite
 * entry takes the payment back, and what was really received, if anything, is recorded as a new one
 * of the same kind. Both count from now on, so a payment an earlier cash close counted comes off the
 * next one.
 */
export async function correctPayment(viewer: Viewer, orderId: string, paymentId: string, input: CorrectPaymentInput, send: Send | null = null): Promise<CorrectPaymentResult> {
  assertPayments(viewer);
  if (!isUuid(orderId) || !isUuid(paymentId)) return { ok: false, reason: 'notFound' };
  const reason = input.reason.replace(/\s+/g, ' ').trim();
  if (!reason || [...reason].length > CORRECTION_REASON_MAX) return { ok: false, reason: 'reason' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `correction:${paymentId}`, async (tx): Promise<CorrectPaymentResult> => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, branchId: true, total: true, cancelledAt: true } });
    if (!o) return { ok: false, reason: 'notFound' };
    const p = await tx.payment.findFirst({
      where: { id: paymentId, orderId },
      select: { id: true, at: true, branchId: true, kind: true, method: true, amount: true, staffId: true, correctedBy: { select: { id: true } }, closes: { take: 1, select: { closeId: true } } },
    });
    if (!p || !isCorrectable({ kind: p.kind, corrected: p.correctedBy !== null }, { cancelled: o.cancelledAt !== null })) return { ok: false, reason: 'gone' };
    const who = { owner: canManageShop(viewer.role), own: p.staffId === viewer.staffId };
    if (!mayCorrect(who, { day: drawerDay(p.at), closed: p.closes.length > 0 }, drawerDay(now))) return { ok: false, reason: 'notYours' };

    const paid = await paidSoFar(tx, o.id);
    const limit = correctionLimit(o.total, paid, p.amount);
    const check = checkCorrection(p, input, limit);
    if (check === 'tooMuch') return { ok: false, reason: 'tooMuch', limit };
    if (check !== 'ok' || input.amount === null) return { ok: false, reason: check === 'ok' ? 'amount' : check };
    const right = input.amount > 0 && isPaymentMethod(input.method) ? { amount: input.amount, method: input.method } : null;

    // At the showroom whose drawer counted it, like the payment itself.
    const entry = { orderId: o.id, branchId: p.branchId, at: now, staffId: viewer.staffId };
    const back = await tx.payment.create({ data: { ...entry, kind: 'correction', method: p.method, amount: -p.amount, correctsId: p.id, note: reason }, select: { id: true } });
    await emit(tx, 'payment.recorded', back.id, now);
    if (right) {
      const again = await tx.payment.create({ data: { ...entry, kind: p.kind, ...right }, select: { id: true } });
      await emit(tx, 'payment.recorded', again.id, now);
    }
    const from = { amount: p.amount, method: p.method };
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'payment_corrected', staffId: viewer.staffId, data: { from, ...(right ? { to: right } : {}) }, note: reason } });
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'payment.corrected',
      entity: 'order',
      entityId: o.id,
      before: from,
      after: { number: o.number, ...(right ?? { amount: 0 }), reason },
    });
    // A message still waiting would ask for the balance as it was.
    await refreshOrderMessages(tx, viewer.tenantId, o.id, { actorId: viewer.staffId, now });
    return { ok: true, number: o.number, balance: balanceOf(o.total, paid - p.amount + (right?.amount ?? 0)) };
  });
}

/* ---------- handover (rule 9) ---------- */

export interface HandOverInput {
  /** The pickup code the customer gives, or the one printed on their receipt */
  code: string;
  /** Halalas paid now; none when nothing is */
  paid: number | null;
  method: string | null;
  /** The counter says the customer owes what isn't paid now */
  owe: boolean;
}

/** receipt: queued when the thank-you with the receipt link is on its way, byHand when the shop sends it itself; none when the customer gets no messages */
type HandedOver = { ok: true; number: number; owed: number; receipt: 'queued' | 'byHand' | 'none' };

export type HandOverResult =
  | HandedOver
  | { ok: false; reason: 'notFound' | 'cancelled' | 'delivered' | 'notReady' | 'code' | 'amount' | 'tooMuch' | 'owe' | 'method' }
  | SavedBefore<HandedOver>;

/**
 * Hands the order over to the customer, or confirms the driver delivered it (rule 9): once every
 * piece is ready, with the order's pickup code, recording the balance paid or, said in so many
 * words, owed (decision 1). Every piece is then delivered.
 */
export async function handOver(viewer: Viewer, orderId: string, input: HandOverInput, send: Send | null = null): Promise<HandOverResult> {
  assertHandOver(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `handover:${orderId}`, async (tx): Promise<HandOverResult> => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        number: true,
        branchId: true,
        total: true,
        pickupCode: true,
        delivery: true,
        cancelledAt: true,
        deliveredAt: true,
        items: { select: { stage: true, needsEmbroidery: true } },
      },
    });
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt) return { ok: false, reason: 'cancelled' };
    if (o.deliveredAt) return { ok: false, reason: 'delivered' };
    if (!canHandOver({ cancelled: false, items: o.items })) return { ok: false, reason: 'notReady' };
    if (!pickupCodeMatches(input.code, o.pickupCode)) return { ok: false, reason: 'code' };

    const balance = balanceOf(o.total, await paidSoFar(tx, o.id));
    const settled = settle(balance, input.paid, input.owe);
    if (!settled.ok) return settled;
    if (settled.paid > 0) {
      if (!can(viewer.role, 'takePayment')) throw new PermissionError('This role does not take payments');
      if (!isPaymentMethod(input.method)) return { ok: false, reason: 'method' };
      await receive(tx, viewer, o, { method: input.method, amount: settled.paid, at: now });
    }
    await tx.orderItem.updateMany({ where: { orderId: o.id }, data: { stage: 'done', problem: null } });
    await tx.order.update({ where: { id: o.id }, data: { stage: 'done', deliveredAt: now } });
    // A fitting still to come won't take place: the customer has the garment.
    const fitting = await tx.fitting.findFirst({ where: { orderId: o.id, status: 'booked', at: { gt: now } }, select: { id: true, at: true } });
    if (fitting) {
      await tx.fitting.update({ where: { id: fitting.id }, data: { status: 'cancelled' } });
      await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'fitting_cancelled', staffId: viewer.staffId, data: { at: fitting.at.toISOString() } } });
    }
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'handed_over', staffId: viewer.staffId, data: { owed: settled.owed, delivery: o.delivery } } });
    await emit(tx, 'order.handed_over', o.id, now);
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'order.handed_over',
      entity: 'order',
      entityId: o.id,
      after: { number: o.number, owed: settled.owed, delivery: o.delivery },
    });
    // The customer has it: what was still waiting to go no longer applies. The thank-you carries
    // the receipt link (the prototype's "Delivered" message).
    await stopOrderMessages(tx, o.id, null);
    const message = await orderMessage(tx, viewer.tenantId, 'delivered', o.id, { actorId: viewer.staffId, now });
    return { ok: true, number: o.number, owed: settled.owed, receipt: message.ok ? (message.byHand ? 'byHand' : 'queued') : 'none' };
  });
}

/* ---------- cash close ---------- */

export interface DrawerPaymentRow {
  id: string;
  at: Date;
  orderNumber: number;
  customerName: string;
  kind: PaymentKind;
  method: PaymentMethod;
  /** Halalas; negative for a refund and for a correction */
  amount: number;
  /** Taken back by a correction since */
  corrected: boolean;
  /** On a correction, why */
  note: string | null;
  staffNameAr: string;
  staffNameEn: string | null;
}

export interface CashCloseRow {
  id: string;
  day: Day;
  at: Date;
  openingFloat: number;
  cashIn: number;
  cashOut: number;
  mada: number;
  bank: number;
  expected: number;
  counted: number;
  difference: number;
  kept: number;
  reason: string | null;
  staffNameAr: string;
  staffNameEn: string | null;
}

export interface CashDrawer {
  today: Day;
  branches: BranchOption[];
  /** The showroom whose drawer this is; none when the shop has no showroom */
  branch: BranchOption | null;
  /** The close before this one: what it left in the drawer is today's opening float */
  last: CashCloseRow | null;
  closedToday: boolean;
  /** What the last close left in the drawer; none before the showroom's first close, which says it */
  openingFloat: number;
  totals: DrawerTotals;
  /** The cash the payments brought in, less what was given back */
  cash: number;
  expected: number;
  /** Payments no close has covered yet, oldest first */
  payments: DrawerPaymentRow[];
  /** Earlier closes, newest first */
  history: CashCloseRow[];
}

/** Closes kept on the page. */
const HISTORY = 30;

const CLOSE_SELECT = {
  id: true,
  day: true,
  at: true,
  openingFloat: true,
  cashIn: true,
  cashOut: true,
  mada: true,
  bank: true,
  expected: true,
  counted: true,
  difference: true,
  kept: true,
  reason: true,
  staff: { select: { nameAr: true, nameEn: true } },
} as const;

type CloseRecord = { day: Date; staff: { nameAr: string; nameEn: string | null } } & Omit<CashCloseRow, 'day' | 'staffNameAr' | 'staffNameEn'>;

function closeRow({ staff, day, ...c }: CloseRecord): CashCloseRow {
  return { ...c, day: dayOf(day), staffNameAr: staff.nameAr, staffNameEn: staff.nameEn };
}

/** The payments of a showroom that no close has covered yet. */
async function openPayments(tx: TenantDb, branchId: string) {
  return tx.payment.findMany({
    where: { branchId, closes: { none: {} } },
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      at: true,
      kind: true,
      method: true,
      amount: true,
      correctsId: true,
      note: true,
      correctedBy: { select: { id: true } },
      staff: { select: { nameAr: true, nameEn: true } },
      order: { select: { number: true, customer: { select: { name: true } } } },
    },
  });
}

/** The drawers to count: the open showrooms', and any other branch's with payments nobody has counted yet, such as a showroom closed since. */
async function drawers(tx: TenantDb): Promise<BranchOption[]> {
  const open = await showrooms(tx);
  const uncounted = await tx.payment.groupBy({ by: ['branchId'], where: { branchId: { notIn: open.map((b) => b.id) }, closes: { none: {} } } });
  if (!uncounted.length) return open;
  const others = await tx.branch.findMany({
    where: { id: { in: uncounted.map((u) => u.branchId) } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, nameAr: true, nameEn: true },
  });
  return [...open, ...others];
}

/**
 * A showroom's drawer (the prototype's cash close): the float left at the last close, the
 * payments taken since by method, the cash that should be there, and the closes before.
 */
export async function cashDrawer(viewer: Viewer, branchId: string | null): Promise<CashDrawer> {
  assertFinance(viewer);
  const today = drawerDay(new Date());
  return withTenant(viewer.tenantId, async (tx): Promise<CashDrawer> => {
    const branches = await drawers(tx);
    const branch = branches.find((b) => b.id === branchId) ?? branches[0] ?? null;
    const empty = { cashIn: 0, cashOut: 0, mada: 0, bank: 0 };
    if (!branch) return { today, branches, branch: null, last: null, closedToday: false, openingFloat: 0, totals: empty, cash: 0, expected: 0, payments: [], history: [] };
    const closes = await tx.cashClose.findMany({ where: { branchId: branch.id }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: HISTORY, select: CLOSE_SELECT });
    const history = closes.map(closeRow);
    const last = history[0] ?? null;
    const rows = await openPayments(tx, branch.id);
    const totals = drawerTotals(rows);
    const openingFloat = last?.kept ?? 0;
    return {
      today,
      branches,
      branch,
      last,
      closedToday: closedOn(last, today),
      openingFloat,
      totals,
      cash: expectedCash(0, totals),
      expected: expectedCash(openingFloat, totals),
      payments: rows.map((p) => ({
        id: p.id,
        at: p.at,
        orderNumber: p.order.number,
        customerName: p.order.customer.name,
        kind: p.kind,
        method: p.method,
        amount: p.amount,
        corrected: p.correctedBy !== null,
        note: p.note,
        staffNameAr: p.staff.nameAr,
        staffNameEn: p.staff.nameEn,
      })),
      history,
    };
  });
}

export interface CloseDayInput {
  /** At a showroom's first close, the float its drawer started with; after that the last close says it */
  opening: number | null;
  counted: number | null;
  kept: number | null;
  reason: string | null;
  /** The cash from payments the page showed: one taken or given back since changes it */
  cash: number;
}

export type CloseDayResult =
  | { ok: true; difference: number }
  | { ok: false; reason: 'notFound' | 'closed' | 'changed' }
  | { ok: false; reason: 'invalid'; problems: Extract<CloseCheck, { ok: false }>['problems'] }
  | SavedBefore<{ ok: true; difference: number }>;

/**
 * Counts the drawer and closes the day: covers every payment no close has, keeps the difference
 * with its reason and the name of whoever closed, and what stays in the drawer for tomorrow.
 * Once a day per showroom; what is paid afterwards goes into the next close.
 */
export async function closeDay(viewer: Viewer, branchId: string, input: CloseDayInput, send: Send | null = null): Promise<CloseDayResult> {
  assertFinance(viewer);
  if (!isUuid(branchId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  const today = drawerDay(now);
  return saveOnce(viewer.tenantId, send, `close:${branchId}`, async (tx): Promise<CloseDayResult> => {
    // One close at a time per showroom.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cash-close:${branchId}`}))`;
    if (!(await drawers(tx)).some((b) => b.id === branchId)) return { ok: false, reason: 'notFound' };
    const last = await tx.cashClose.findFirst({ where: { branchId }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { day: true, kept: true } });
    if (closedOn(last ? { day: dayOf(last.day) } : null, today)) return { ok: false, reason: 'closed' };
    const rows = await openPayments(tx, branchId);
    const totals = drawerTotals(rows);
    const cash = expectedCash(0, totals);
    if (cash !== input.cash) return { ok: false, reason: 'changed' };
    const check = checkClose({ opening: last ? last.kept : input.opening, cash, counted: input.counted, kept: input.kept, reason: input.reason });
    if (!check.ok || input.counted === null) return { ok: false, reason: 'invalid', problems: check.ok ? { counted: 'amount' } : check.problems };
    const { expected } = check;
    const reason = check.difference === 0 ? null : (input.reason?.trim() ?? null);
    const close = await tx.cashClose.create({
      data: {
        branchId,
        day: dateOf(today),
        at: now,
        openingFloat: check.opening,
        ...totals,
        expected,
        counted: input.counted,
        difference: check.difference,
        kept: check.kept,
        reason,
        staffId: viewer.staffId,
      },
      select: { id: true },
    });
    if (rows.length) await tx.cashClosePayment.createMany({ data: rows.map((p) => ({ closeId: close.id, paymentId: p.id })) });
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'cash.closed',
      entity: 'branch',
      entityId: branchId,
      after: { day: today, payments: rows.length, opening: check.opening, expected, counted: input.counted, difference: check.difference, kept: check.kept, reason },
    });
    return { ok: true, difference: check.difference };
  });
}
