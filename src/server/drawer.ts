import 'server-only';
import type { Day } from '@/domain/calendar';
import type { PaymentMethod } from '@/domain/order';
import { checkClose, closedOn, drawerDay, drawerTotals, expectedCash, type CloseCheck, type DrawerTotals, type PaymentKind } from '@/domain/payment';
import { canOpen } from '@/domain/roles';
import { audit } from './audit';
import { isUuid } from './ids';
import { saveOnce, type SavedBefore, type Send } from './once';
import { showrooms, type BranchOption } from './orders';
import { PermissionError, type Viewer } from './permissions';
import { withTenant, type TenantDb } from './tenant';

/**
 * Each showroom's drawer (rule 10): what its payments brought in, the cash taken out of it for something
 * other than an order (decision 441), and its daily close, which counts both. The close is in Finance,
 * which only the owner opens (ROLEV).
 */

function assertFinance(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'finance')) throw new PermissionError('This role does not open finance');
}

/** A day as stored in a date column, and back. */
const dateOf = (day: Day) => new Date(`${day}T00:00:00.000Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/* ---------- cash close ---------- */

export interface DrawerPaymentRow {
  id: string;
  at: Date;
  orderNumber: number;
  customerName: string;
  /** A sale to the shop's cash customer, who gave no name */
  walkIn: boolean;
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

/** Cash that left the drawer for something other than an order, or was put back. */
export interface DrawerMoveRow {
  id: string;
  at: Date;
  kind: DrawerMoveKind;
  /** Halalas; negative out of the drawer */
  amount: number;
  nameAr: string;
  nameEn: string | null;
  /** Put back since */
  corrected: boolean;
  /** It puts another one back */
  correction: boolean;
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
  paidOut: number;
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
  /** The cash the payments brought in, less what was given back and what was paid out of the drawer */
  cash: number;
  expected: number;
  /** Payments no close has covered yet, oldest first; and what else left the drawer since */
  /** The latest since the last close; `taken`: how many there are */
  payments: DrawerPaymentRow[];
  taken: number;
  moves: DrawerMoveRow[];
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
  paidOut: true,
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

/** Payments the drawer's page lists at most: a shop that never closes its drawer has thousands of them. */
export const PAYMENTS_SHOWN = 200;

/** The payments of a showroom that no close has covered yet, as its sums need them. */
async function openPayments(tx: TenantDb, branchId: string) {
  return tx.payment.findMany({ where: { branchId, closes: { none: {} } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true, method: true, amount: true, correctsId: true } });
}

/** The latest of them in full, the first one first. */
async function latestPayments(tx: TenantDb, branchId: string) {
  const rows = await tx.payment.findMany({
    where: { branchId, closes: { none: {} } },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: PAYMENTS_SHOWN,
    select: {
      id: true,
      at: true,
      kind: true,
      method: true,
      amount: true,
      note: true,
      correctedBy: { select: { id: true } },
      staff: { select: { nameAr: true, nameEn: true } },
      order: { select: { number: true, customer: { select: { name: true, walkIn: true } } } },
    },
  });
  return rows.reverse();
}

/** What else left a showroom's drawer, or was put back, that no close has covered yet. */
async function openMoves(tx: TenantDb, branchId: string) {
  return tx.drawerMove.findMany({
    where: { branchId, closes: { none: {} } },
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: { id: true, at: true, kind: true, amount: true, nameAr: true, nameEn: true, correctsId: true, correctedBy: { select: { id: true } }, staff: { select: { nameAr: true, nameEn: true } } },
  });
}

/** The drawers to count: the open showrooms', and any other branch's with money nobody has counted yet, such as a showroom closed since. */
async function drawers(tx: TenantDb): Promise<BranchOption[]> {
  const open = await showrooms(tx);
  const elsewhere = { branchId: { notIn: open.map((b) => b.id) }, closes: { none: {} } };
  const uncounted = [...(await tx.payment.groupBy({ by: ['branchId'], where: elsewhere })), ...(await tx.drawerMove.groupBy({ by: ['branchId'], where: elsewhere }))];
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
    if (!branch) return { today, branches, branch: null, last: null, closedToday: false, openingFloat: 0, totals: drawerTotals([]), cash: 0, expected: 0, taken: 0, payments: [], moves: [], history: [] };
    const closes = await tx.cashClose.findMany({ where: { branchId: branch.id }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: HISTORY, select: CLOSE_SELECT });
    const history = closes.map(closeRow);
    const last = history[0] ?? null;
    const rows = await openPayments(tx, branch.id);
    const latest = await latestPayments(tx, branch.id);
    const moves = await openMoves(tx, branch.id);
    const totals = drawerTotals(rows, moves);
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
      taken: rows.length,
      payments: latest.map((p) => ({
        id: p.id,
        at: p.at,
        orderNumber: p.order.number,
        customerName: p.order.customer.name,
        walkIn: p.order.customer.walkIn,
        kind: p.kind,
        method: p.method,
        amount: p.amount,
        corrected: p.correctedBy !== null,
        note: p.note,
        staffNameAr: p.staff.nameAr,
        staffNameEn: p.staff.nameEn,
      })),
      moves: moves.map((m) => ({
        id: m.id, at: m.at, kind: m.kind as DrawerMoveKind, amount: m.amount, nameAr: m.nameAr, nameEn: m.nameEn, corrected: m.correctedBy !== null, correction: m.correctsId !== null,
        staffNameAr: m.staff.nameAr, staffNameEn: m.staff.nameEn,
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
  /** The cash of the payments, and of what else left the drawer, as the page showed it: one recorded since changes it */
  cash: number;
}

export type CloseDayResult =
  | { ok: true; difference: number }
  | { ok: false; reason: 'notFound' | 'closed' | 'changed' }
  | { ok: false; reason: 'invalid'; problems: Extract<CloseCheck, { ok: false }>['problems'] }
  | SavedBefore<{ ok: true; difference: number }>;

/** One at a time per drawer: its close, and cash paid out of it. */
async function lockDrawer(tx: TenantDb, branchId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cash-close:${branchId}`}))`;
}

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
    await lockDrawer(tx, branchId);
    if (!(await drawers(tx)).some((b) => b.id === branchId)) return { ok: false, reason: 'notFound' };
    const last = await tx.cashClose.findFirst({ where: { branchId }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { day: true, kept: true } });
    if (closedOn(last ? { day: dayOf(last.day) } : null, today)) return { ok: false, reason: 'closed' };
    const rows = await openPayments(tx, branchId);
    const moves = await openMoves(tx, branchId);
    const totals = drawerTotals(rows, moves);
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
    if (moves.length) await tx.cashCloseMove.createMany({ data: moves.map((m) => ({ closeId: close.id, moveId: m.id })) });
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

/* ---------- cash that leaves the drawer for something other than an order (decision 441) ---------- */

/** What for: a supplier, an advance or a wage paid, what the shop spent; cash taken to the bank; what the owner took, or put in. */
export type DrawerMoveKind = 'supplier' | 'advance' | 'wage' | 'expense' | 'deposit' | 'owner';

/** What a drawer should hold now by its payments and its last close; null before its first close, which says what it started with. */
async function heldIn(tx: TenantDb, branchId: string): Promise<number | null> {
  const last = await tx.cashClose.findFirst({ where: { branchId }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { kept: true } });
  return last && expectedCash(last.kept, drawerTotals(await openPayments(tx, branchId), await openMoves(tx, branchId)));
}

/** The showrooms whose drawer something can be paid from, with what each should hold. */
export async function drawersToPayFrom(tx: TenantDb): Promise<(BranchOption & { held: number | null })[]> {
  const rooms = await showrooms(tx);
  const drawersNow: (BranchOption & { held: number | null })[] = [];
  for (const room of rooms) drawersNow.push({ ...room, held: await heldIn(tx, room.id) });
  return drawersNow;
}

export interface PaidOut {
  branchId: string;
  /** Halalas, more than nothing */
  amount: number;
  kind: DrawerMoveKind;
  /** Who was paid */
  nameAr: string;
  nameEn: string | null;
  /** The row it goes with, in the section that recorded it */
  entityId: string;
  staffId: string;
  at: Date;
}

/** Records cash taken out of a showroom's drawer, in the transaction that recorded what for: its next close counts it. More than the drawer should hold is refused. */
export async function payFromDrawer(tx: TenantDb, { amount, ...paid }: PaidOut): Promise<{ ok: true } | { ok: false; reason: 'noDrawer' } | { ok: false; reason: 'notEnough'; held: number }> {
  if (!(await showrooms(tx)).some((b) => b.id === paid.branchId)) return { ok: false, reason: 'noDrawer' };
  await lockDrawer(tx, paid.branchId);
  const held = await heldIn(tx, paid.branchId);
  if (held !== null && amount > held) return { ok: false, reason: 'notEnough', held };
  await tx.drawerMove.create({ data: { ...paid, amount: -amount } });
  return { ok: true };
}

/** Cash that a supplier gave back, or that somebody repaid of an advance, goes into a showroom's drawer: its next close counts it with what came in. */
export async function putInDrawer(tx: TenantDb, given: PaidOut): Promise<{ ok: true } | { ok: false; reason: 'noDrawer' }> {
  if (!(await showrooms(tx)).some((b) => b.id === given.branchId)) return { ok: false, reason: 'noDrawer' };
  await lockDrawer(tx, given.branchId);
  await tx.drawerMove.create({ data: given });
  return { ok: true };
}

/** What was recorded as paid from a drawer, or put into it, never was: an opposite row says so, and the next close counts it. */
export async function putBackInDrawer(tx: TenantDb, back: { entityId: string; correctedBy: string; staffId: string; at: Date }): Promise<void> {
  const move = await tx.drawerMove.findFirst({ where: { entityId: back.entityId, correctsId: null, correctedBy: null }, select: { id: true, branchId: true, kind: true, amount: true, nameAr: true, nameEn: true } });
  if (!move) return;
  await lockDrawer(tx, move.branchId);
  const { id, ...of } = move;
  await tx.drawerMove.create({ data: { ...of, amount: -move.amount, correctsId: id, entityId: back.correctedBy, staffId: back.staffId, at: back.at } });
}
