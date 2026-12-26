import 'server-only';
import { monthOf, riyadhDay, type Day } from '@/domain/calendar';
import { MONTH_DAYS } from '@/domain/modules/team/pay';
import { readAmount, readSource, type SourceProblems } from '@/domain/payout';
import type { PaymentMethod } from '@/domain/order';
import { audit } from '../../audit';
import { drawersToPayFrom, payFromDrawer, putBackInDrawer, putInDrawer } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { dateOf, dayOf, isFiled, loadPeople, lockPerson, piecesBetween, worksOn, type FiledPerson } from './load';

/*
 * Advances (decision 456): given from a drawer, by transfer or in cash that wasn't in one; taken back a little each
 * month from the pay, or paid back at once. No instalment is over a tenth of the wage unless the person agreed
 * to it in writing.
 */

/** The most an advance may be: a hundred thousand riyals. */
export const ADVANCE_MAX = 100_000_00;

/** What somebody usually earns in a month: the fixed wage, and for the piece the more of their last payslips' average and their last thirty days. */
export async function usualWage(tx: TenantDb, p: FiledPerson, now: Date): Promise<number> {
  const fixed = p.file.basic + p.file.housing + p.file.other;
  if (p.file.pay !== 'piece') return fixed;
  const slips = await tx.teamPayslip.findMany({ where: { staffId: p.id, payroll: { undoneAt: null } }, orderBy: { payroll: { month: 'desc' } }, take: 3, select: { piecePay: true } });
  const average = slips.length ? Math.round(slips.reduce((sum, s) => sum + s.piecePay, 0) / slips.length) : 0;
  const pieces = (await piecesBetween(tx, [{ staffId: p.id, from: new Date(now.getTime() - MONTH_DAYS * 86_400_000), to: now }])).get(p.id) ?? 0;
  return fixed + Math.max(average, pieces * (p.file.rate ?? 0));
}

export interface AdvanceRow {
  id: string;
  staffId: string;
  kind: 'given' | 'instalment' | 'back';
  amount: number;
  method: PaymentMethod | null;
  day: Day;
  month: string | null;
  corrected: boolean;
  correction: boolean;
}

export interface AdvancesBoard {
  today: Day;
  people: { id: string; nameAr: string; nameEn: string | null; rest: number; given: number; monthly: number | null; agreed: boolean; wage: number }[];
  asks: { id: string; staffId: string; amount: number; createdAt: Date }[];
  moves: AdvanceRow[];
  drawers: (BranchOption & { held: number | null })[];
}

export async function advancesBoard(viewer: Viewer, now: Date = new Date()): Promise<AdvancesBoard> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const people = (await loadPeople(tx, monthOf(today))).filter(isFiled);
    const moves = await tx.teamAdvance.findMany({
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      select: { id: true, staffId: true, kind: true, amount: true, method: true, day: true, correctsId: true, correctedBy: { select: { id: true } }, payslip: { select: { payroll: { select: { month: true } } } } },
    });
    const asks = await tx.teamAsk.findMany({ where: { state: 'asked' }, orderBy: { createdAt: 'asc' }, select: { id: true, staffId: true, amount: true, createdAt: true } });
    const sum = (id: string, given: boolean) => moves.filter((m) => m.staffId === id && (!given || (m.kind === 'given'))).reduce((total, m) => total + m.amount, 0);
    const shown = people.filter((p) => worksOn(p, today) || sum(p.id, false) !== 0);
    const rows: AdvancesBoard['people'] = [];
    for (const p of shown) rows.push({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, rest: sum(p.id, false), given: sum(p.id, true), monthly: p.file.advanceMonthly, agreed: p.file.advanceAgreed, wage: await usualWage(tx, p, now) });
    return {
      today, people: rows, asks, drawers: await drawersToPayFrom(tx),
      moves: moves.slice(0, 40).map((m) => ({ id: m.id, staffId: m.staffId, kind: m.kind as AdvanceRow['kind'], amount: m.amount, method: m.method, day: dayOf(m.day), month: m.payslip?.payroll.month ?? null, corrected: m.correctedBy !== null, correction: m.correctsId !== null })),
    };
  });
}

export interface AdvanceInput {
  amount: string;
  monthly: string;
  /** They agreed in writing to more than a tenth of the wage */
  agreed: boolean;
  from: string;
  day: string;
  /** The request it answers */
  askId: string | null;
}

export type AdvanceField = 'amount' | 'monthly' | 'from' | 'day';
export type AdvanceProblem = 'required' | 'invalid' | 'future' | 'tooOld' | 'overTenth' | 'gone' | 'tooMuch';
export type AdvanceRefusal =
  | { ok: false; reason: 'notFound' }
  /** overTenth: `most` is a tenth of their usual wage; tooMuch: `most` is what is left */
  | { ok: false; reason: 'invalid'; problems: Partial<Record<AdvanceField, AdvanceProblem>>; most: number | null }
  | { ok: false; reason: 'notEnough'; held: number };
type Saved = { ok: true; amount: number };
export type AdvanceResult = Saved | AdvanceRefusal | SavedBefore<Saved>;

export async function giveAdvance(viewer: Viewer, staffId: string, input: AdvanceInput, send: Send | null = null, now: Date = new Date()): Promise<AdvanceResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId) || (input.askId !== null && !isUuid(input.askId))) return { ok: false, reason: 'notFound' };
  const amount = readAmount(input.amount, ADVANCE_MAX), monthly = readAmount(input.monthly, ADVANCE_MAX), source = readSource(input.from, input.day, riyadhDay(now));
  const problems: Partial<Record<AdvanceField, AdvanceProblem>> = { ...(amount.problem && { amount: amount.problem }), ...(monthly.problem && { monthly: monthly.problem }), ...(source.problems satisfies SourceProblems) };
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems, most: null };
  return saveOnce(viewer.tenantId, send, `team.advance:${staffId}`, async (tx): Promise<Saved | AdvanceRefusal> => {
    await assertModule(tx, 'team', now);
    if (!(await lockPerson(tx, staffId))) return { ok: false, reason: 'notFound' };
    const [person] = (await loadPeople(tx, monthOf(riyadhDay(now)), [staffId])).filter(isFiled);
    if (!person) return { ok: false, reason: 'notFound' };
    const ask = input.askId ? await tx.teamAsk.findFirst({ where: { id: input.askId, staffId, state: 'asked' }, select: { id: true } }) : null;
    if (input.askId && !ask) return { ok: false, reason: 'notFound' };
    const tenth = Math.floor((await usualWage(tx, person, now)) / 10);
    if (monthly.amount > tenth && !input.agreed) return { ok: false, reason: 'invalid', problems: { monthly: 'overTenth' }, most: tenth };
    // Checked before anything is written: what a refusal leaves behind is saved with it.
    const id = crypto.randomUUID(), { branchId, method, day } = source.data;
    if (branchId) {
      if (!isUuid(branchId)) return { ok: false, reason: 'invalid', problems: { from: 'gone' }, most: null };
      const out = await payFromDrawer(tx, { branchId, amount: amount.amount, kind: 'advance', nameAr: person.nameAr, nameEn: person.nameEn, entityId: id, staffId: viewer.staffId, at: now });
      if (!out.ok) return out.reason === 'notEnough' ? out : { ok: false, reason: 'invalid', problems: { from: 'gone' }, most: null };
    }
    await tx.teamAdvance.create({ data: { id, staffId, kind: 'given', amount: amount.amount, method, branchId, day: dateOf(day), byId: viewer.staffId, at: now } });
    await tx.teamFile.update({ where: { tenantId_staffId: { tenantId: viewer.tenantId, staffId } }, data: { advanceMonthly: monthly.amount, advanceAgreed: input.agreed && monthly.amount > tenth } });
    if (ask) await tx.teamAsk.update({ where: { id: ask.id }, data: { state: 'agreed', decidedAt: now } });
    await emit(tx, 'advance.recorded', id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.advance_given', entity: 'staff', entityId: staffId, after: { advance: id, amount: amount.amount, monthly: monthly.amount, method, branchId } });
    return { ok: true, amount: amount.amount };
  });
}

/** They paid some of it back at once, in cash or by transfer. */
export async function advanceBack(viewer: Viewer, staffId: string, input: { amount: string; from: string; day: string }, send: Send | null = null, now: Date = new Date()): Promise<AdvanceResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId)) return { ok: false, reason: 'notFound' };
  const amount = readAmount(input.amount, ADVANCE_MAX), source = readSource(input.from, input.day, riyadhDay(now));
  const problems: Partial<Record<AdvanceField, AdvanceProblem>> = { ...(amount.problem && { amount: amount.problem }), ...source.problems };
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems, most: null };
  return saveOnce(viewer.tenantId, send, `team.advance_back:${staffId}`, async (tx): Promise<Saved | AdvanceRefusal> => {
    await assertModule(tx, 'team', now);
    if (!(await lockPerson(tx, staffId))) return { ok: false, reason: 'notFound' };
    const [person] = await loadPeople(tx, null, [staffId]);
    if (!person) return { ok: false, reason: 'notFound' };
    const left = (await tx.teamAdvance.aggregate({ where: { staffId }, _sum: { amount: true } }))._sum.amount ?? 0;
    if (amount.amount > left) return { ok: false, reason: 'invalid', problems: { amount: 'tooMuch' }, most: left };
    const id = crypto.randomUUID(), { branchId, method, day } = source.data;
    if (branchId) {
      const kept = isUuid(branchId) && (await putInDrawer(tx, { branchId, amount: amount.amount, kind: 'advance', nameAr: person.nameAr, nameEn: person.nameEn, entityId: id, staffId: viewer.staffId, at: now })).ok;
      if (!kept) return { ok: false, reason: 'invalid', problems: { from: 'gone' }, most: null };
    }
    await tx.teamAdvance.create({ data: { id, staffId, kind: 'back', amount: -amount.amount, method, branchId, day: dateOf(day), byId: viewer.staffId, at: now } });
    await emit(tx, 'advance.recorded', id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.advance_back', entity: 'staff', entityId: staffId, after: { advance: id, amount: amount.amount, method, branchId } });
    return { ok: true, amount: amount.amount };
  });
}

export type UndoAdvance = { ok: true } | { ok: false; reason: 'notFound' | 'instalment' | 'repaid' };

/** It was recorded by mistake: an opposite row takes it back, and the drawer has its cash again. An instalment goes back with its month's pay. */
export async function undoAdvance(viewer: Viewer, id: string, now: Date = new Date()): Promise<UndoAdvance> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<UndoAdvance> => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamAdvance.findFirst({ where: { id, correctsId: null }, select: { staffId: true } });
    if (!found || !(await lockPerson(tx, found.staffId))) return { ok: false, reason: 'notFound' };
    const { correctedBy, ...of } = await tx.teamAdvance.findUniqueOrThrow({ where: { id }, select: { staffId: true, kind: true, amount: true, method: true, branchId: true, day: true, correctedBy: { select: { id: true } } } });
    if (of.kind === 'instalment') return { ok: false, reason: 'instalment' };
    // Pressed twice, it is taken back once.
    if (correctedBy) return { ok: true };
    const left = (await tx.teamAdvance.aggregate({ where: { staffId: of.staffId }, _sum: { amount: true } }))._sum.amount ?? 0;
    // Some of it was paid back already: what was taken from their wage can't be left owing them.
    if (of.kind === 'given' && of.amount > left) return { ok: false, reason: 'repaid' };
    const back = await tx.teamAdvance.create({ data: { ...of, amount: -of.amount, correctsId: id, byId: viewer.staffId, at: now }, select: { id: true } });
    if (of.branchId) await putBackInDrawer(tx, { entityId: id, correctedBy: back.id, staffId: viewer.staffId, at: now });
    await emit(tx, 'advance.recorded', back.id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.advance_undone', entity: 'staff', entityId: of.staffId, after: { advance: id, amount: of.amount } });
    return { ok: true };
  });
}

/** Says no to an advance somebody asked for; saying yes is giving it. */
export async function refuseAsk(viewer: Viewer, id: string, now: Date = new Date()): Promise<boolean> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const ask = await tx.teamAsk.findUnique({ where: { id }, select: { staffId: true, state: true } });
    if (!ask || ask.state === 'agreed') return false;
    if (ask.state === 'refused') return true;
    await tx.teamAsk.updateMany({ where: { id, state: 'asked' }, data: { state: 'refused', decidedAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'team.advance_refused', entity: 'staff', entityId: ask.staffId, after: { ask: id } });
    return true;
  });
}
