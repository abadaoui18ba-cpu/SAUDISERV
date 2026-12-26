import 'server-only';
import { parseRiyals } from '@/domain/amounts';
import { riyadhDay, type Day } from '@/domain/calendar';
import { isRightWhy, moveLines, readMove, rightLines, type MoveField, type MoveInput, type MoveKind, type MoveProblem, type RightWhy } from '@/domain/modules/books/move';
import { PAYOUT_MAX } from '@/domain/payout';
import { audit } from '../../audit';
import { drawersToPayFrom, payFromDrawer, putBackInDrawer, putInDrawer } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { aheadOf, type AheadView } from './ahead';
import { dateOf, dayOf, post, sumsOf } from './ledger';
import { withBooks } from './open';

/** Where the shop's money is (decision 465): each drawer, the cash outside them, and the bank as Khayt knows it; and what moves between them. */

export interface MoveRow {
  id: string;
  kind: MoveKind | 'right';
  amount: number;
  account: 'bank' | 'cash';
  drawer: { nameAr: string; nameEn: string | null } | null;
  why: RightWhy | null;
  day: Day;
}

export interface Boxes {
  /** Held is null before a drawer's first close */
  drawers: (BranchOption & { held: number | null })[];
  /** Null until the owner said what was there: Khayt can't know it before */
  cash: number | null;
  bank: number | null;
}

/** What the bank and the cash outside the drawers hold by the ledger, and whether somebody ever said what was in them. */
async function known(tx: TenantDb): Promise<{ bank: number; cash: number; said: { bank: boolean; cash: boolean } }> {
  const bank = await tx.booksLine.aggregate({ where: { account: 'bank' }, _sum: { amount: true } });
  const cash = await tx.booksLine.aggregate({ where: { account: 'cash', branchId: null }, _sum: { amount: true } });
  const said = await tx.booksMove.findMany({ where: { kind: 'right', removedAt: null }, distinct: ['account'], select: { account: true } });
  return { bank: bank._sum.amount ?? 0, cash: cash._sum.amount ?? 0, said: { bank: said.some((s) => s.account === 'bank'), cash: said.some((s) => s.account === 'cash') } };
}

export async function boxesOf(tx: TenantDb): Promise<Boxes> {
  const { bank, cash, said } = await known(tx);
  return { drawers: await drawersToPayFrom(tx), bank: said.bank ? bank : null, cash: said.cash ? cash : null };
}

export interface BoxesView extends Boxes {
  today: Day;
  moves: MoveRow[];
  /** What the shop owes besides its suppliers: wages agreed to, and the insurance that they said */
  owes: { suppliers: number; wages: number; insurance: number };
  ahead: AheadView | null;
}

export const MOVES_SHOWN = 20;

export async function boxesView(viewer: Viewer, now: Date = new Date()): Promise<BoxesView> {
  return withBooks(viewer, now, async (tx, today) => {
    const boxes = await boxesOf(tx), sums = await sumsOf(tx);
    const moves = await tx.booksMove.findMany({ where: { removedAt: null }, orderBy: [{ day: 'desc' }, { at: 'desc' }], take: MOVES_SHOWN, select: { id: true, kind: true, amount: true, account: true, why: true, day: true, drawer: { select: { nameAr: true, nameEn: true } } } });
    return {
      ...boxes, today, moves: moves.map((m) => ({ ...m, kind: m.kind as MoveRow['kind'], account: m.account as 'bank' | 'cash', why: isRightWhy(m.why) ? m.why : null, day: dayOf(m.day) })),
      owes: { suppliers: -(sums.suppliers ?? 0) + 0, wages: -(sums.wagesDue ?? 0) + 0, insurance: -(sums.insuranceDue ?? 0) + 0 },
      ahead: boxes.bank === null ? null : await aheadOf(tx, boxes, today, now),
    };
  });
}

/* ------------------------------------------------------------------ Moving it */

export interface MoveForm {
  today: Day;
  boxes: Boxes;
}

export async function moveForm(viewer: Viewer, now: Date = new Date()): Promise<MoveForm> {
  return withBooks(viewer, now, async (tx, today) => ({ today, boxes: await boxesOf(tx) }));
}

type Moved = { ok: true; id: string; amount: number };
export type RecordMoveResult =
  | Moved
  | { ok: false; reason: 'invalid'; problems: Partial<Record<MoveField, MoveProblem>> }
  | { ok: false; reason: 'notEnough'; held: number }
  | SavedBefore<Moved>;

export async function recordMove(viewer: Viewer, input: MoveInput, send: Send | null = null, now: Date = new Date()): Promise<RecordMoveResult> {
  assertRunsBooks(viewer);
  const { data, problems } = readMove(input, riyadhDay(now));
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return saveOnce(viewer.tenantId, send, 'books.move', async (tx): Promise<Exclude<RecordMoveResult, SavedBefore<Moved>>> => {
    await assertModule(tx, 'books', now);
    const { drawerId, account } = data.box, id = crypto.randomUUID();
    if (drawerId) {
      if (!isUuid(drawerId)) return { ok: false, reason: 'invalid', problems: { box: 'gone' } };
      const cash = { branchId: drawerId, amount: data.amount, kind: data.kind === 'deposit' ? ('deposit' as const) : ('owner' as const), nameAr: '', nameEn: null, entityId: id, staffId: viewer.staffId, at: now };
      const done = data.kind === 'gave' ? await putInDrawer(tx, cash) : await payFromDrawer(tx, cash);
      if (!done.ok) return done.reason === 'notEnough' ? done : { ok: false, reason: 'invalid', problems: { box: 'gone' } };
    }
    await tx.booksMove.create({ data: { id, kind: data.kind, amount: data.amount, account, drawerId, day: dateOf(data.day), staffId: viewer.staffId, at: now } });
    await post(tx, 'move', id, { day: data.day, ref: null, nameAr: null, nameEn: null, lines: moveLines(data) }, now);
    await audit(tx, { actorId: viewer.staffId, action: 'books.moved', entity: 'books_move', entityId: id, after: { kind: data.kind, amount: data.amount, account, branch: drawerId } });
    return { ok: true, id, amount: data.amount };
  });
}

/** It never happened: a drawer has its cash as before, and the ledger takes it back. */
export async function removeMove(viewer: Viewer, id: string, now: Date = new Date()): Promise<boolean> {
  assertRunsBooks(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'books', now);
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM books_moves WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked) return false;
    const m = await tx.booksMove.findUniqueOrThrow({ where: { id }, select: { kind: true, amount: true, drawerId: true, removedAt: true } });
    if (m.removedAt) return true;
    if (m.drawerId) await putBackInDrawer(tx, { entityId: id, correctedBy: id, staffId: viewer.staffId, at: now });
    await tx.booksMove.update({ where: { id }, data: { removedAt: now } });
    await post(tx, 'move', id, null, now);
    await audit(tx, { actorId: viewer.staffId, action: 'books.move_undone', entity: 'books_move', entityId: id, after: { kind: m.kind, amount: m.amount } });
    return true;
  });
}

/* ------------------------------------------------------------------ What is really there */

export type RightField = 'bank' | 'cash' | 'why';
export type RightResult = { ok: true } | { ok: false; reason: 'invalid'; problems: Partial<Record<RightField, 'required' | 'invalid'>> } | SavedBefore<{ ok: true }>;

/** What somebody counted or read in the bank: nothing at all is a figure too, and a bank account can be below it. */
function readHolds(typed: string, below: boolean): number | null {
  const minus = below && /^\s*[-−]/.test(typed), amount = /^\s*[0٠]+([.,٫]0+)?\s*$/.test(typed) ? 0 : parseRiyals(minus ? typed.replace(/[-−]/, '') : typed);
  return amount === null || amount > PAYOUT_MAX * 10 ? null : minus ? -amount : amount;
}

/** Says what the bank, or the cash outside the drawers, holds now; one left empty stays as it is. The first time the difference is the owner's money. */
export async function setRight(viewer: Viewer, input: { bank: string; cash: string; why: string }, send: Send | null = null, now: Date = new Date()): Promise<RightResult> {
  assertRunsBooks(viewer);
  const problems: Partial<Record<RightField, 'required' | 'invalid'>> = {};
  const typed = (['bank', 'cash'] as const).filter((k) => input[k].trim()), holds = { bank: readHolds(input.bank, true), cash: readHolds(input.cash, false) };
  for (const k of typed) if (holds[k] === null) problems[k] = 'invalid';
  if (!typed.length) problems.bank = 'required';
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return saveOnce(viewer.tenantId, send, 'books.right', async (tx): Promise<Exclude<RightResult, SavedBefore<{ ok: true }>>> => {
    await assertModule(tx, 'books', now);
    const is = await known(tx), today = riyadhDay(now);
    if (!isRightWhy(input.why) && typed.some((k) => is.said[k] && holds[k] !== is[k])) return { ok: false, reason: 'invalid', problems: { why: 'required' } };
    for (const account of typed) {
      const amount = holds[account] ?? 0, id = crypto.randomUUID(), why: RightWhy = is.said[account] && isRightWhy(input.why) ? input.why : 'owner';
      await tx.booksMove.create({ data: { id, kind: 'right', amount, account, why, day: dateOf(today), staffId: viewer.staffId, at: now } });
      if (amount !== is[account]) await post(tx, 'move', id, { day: today, ref: null, nameAr: null, nameEn: null, lines: rightLines(account, is[account], amount, why) }, now);
      await audit(tx, { actorId: viewer.staffId, action: 'books.set_right', entity: 'books_move', entityId: id, after: { account, amount, difference: amount - is[account], first: !is.said[account] } });
    }
    return { ok: true };
  });
}
