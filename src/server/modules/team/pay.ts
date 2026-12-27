import 'server-only';
import { addDays, type Day, daysBetween, firstOf, isMonth, lastOf, type Month, monthAfter, monthOf, riyadhDay, riyadhMoment } from '@/domain/calendar';
import { csvText } from '@/domain/csv';
import { sar } from '@/domain/invoice';
import type { DayState } from '@/domain/modules/team/attendance';
import { stretchesOf } from '@/domain/modules/team/closures';
import { daysWithin, leaveDays, SICK_FULL } from '@/domain/modules/team/leave';
import { mayApprove, payOf, serviceDays, unpaidThirtieths, type PayFigures, type PayKind } from '@/domain/modules/team/pay';
import type { PaymentMethod } from '@/domain/order';
import { readAmount, readSource, type SourceProblems } from '@/domain/payout';
import { toLatinDigits } from '@/domain/phone';
import { audit } from '../../audit';
import { drawersToPayFrom, payFromDrawer, putBackInDrawer } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { advancesLeft, attendanceOf, dateOf, dayOf, isFiled, loadLeaves, loadPeople, piecesBetween, unfiledOf, type Attendance, type FiledPerson } from './load';

/*
 * A month's pay (decisions 452 and 453): worked out from the file, the attendance, the leave, the pieces the
 * workshop's screen counted and the advance; the owner changes what they want, then agrees to it. Its figures are
 * then kept as they were, and never worked out again. Khayt moves no money: it says what to pay, and what was paid.
 */

/** The months the page goes back to. */
export const MONTHS_BACK = 12;

/** What the owner should look at before agreeing to somebody's pay. */
export type PayNote = 'noRate' | 'noHours' | 'noId' | 'noIban' | 'sick' | 'tooMuch';

export interface PayAdjust {
  absentDays: number | null;
  overtimeMinutes: number | null;
  added: number;
  addedWhy: string | null;
  taken: number;
  takenWhy: string | null;
  noInstalment: boolean;
}

const NO_ADJUST: PayAdjust = { absentDays: null, overtimeMinutes: null, added: 0, addedWhy: null, taken: 0, takenWhy: null, noInstalment: false };

export interface PayLine extends PayFigures {
  staffId: string;
  nameAr: string;
  nameEn: string | null;
  kind: PayKind;
  adjust: PayAdjust;
  /** What the attendance says of absence and overtime, before the owner's own word, and the days of absence */
  said: { absentDays: number; overtimeMinutes: number; lateDays: number; absent: Day[] };
  countedFrom: Date;
  countedTo: Date;
  /** Thirtieths of the month before that are paid here: they joined in it, once its pay was agreed to */
  daysBefore: number;
  /** Of the days of unpaid leave, those that haven't come yet */
  unpaidAhead: number;
  advanceLeft: number;
  notes: PayNote[];
}

/** Days when two people or more were due at a branch and nobody came: it was closed, perhaps, and nobody said so. */
export interface EmptyDays {
  /** Null: at every branch */
  branchId: string | null;
  fromDay: Day;
  toDay: Day;
}

/** The pay of these people for a month as it stands now, before anybody agrees to it. */
export const draftLines = async (tx: TenantDb, month: Month, now: Date, ids?: readonly string[]): Promise<PayLine[]> => (await draftOf(tx, month, now, ids)).lines;

async function draftOf(tx: TenantDb, month: Month, now: Date, ids?: readonly string[]): Promise<{ lines: PayLine[]; empty: EmptyDays[]; since: Day | null }> {
  const first = firstOf(month), last = lastOf(month), start = riyadhMoment(first);
  const spans = await spansOf(tx, (await loadPeople(tx, month, ids)).filter(isFiled).filter((p) => p.active || p.file.leftOn), month, now);
  // Who left before the month may still be owed what they did after the one before was agreed to.
  const people = spans.filter((s) => s.from < start || serviceDays(month, s.person.file.joinedOn, s.person.file.leftOn) > 0);
  if (!people.length) return { lines: [], empty: [], since: null };
  const from = people.reduce((least, s) => (s.from < least ? s.from : least), start), counted = addDays(riyadhDay(people[0]?.to ?? now), -1);
  const days = await attendanceOf(tx, people.map((s) => s.person), riyadhDay(from), counted, now), left = await advancesLeft(tx);
  const yearAgo = addDays(last, -365), leaves = await loadLeaves(tx, { from: yearAgo, to: last, state: 'agreed' });
  const adjusts = new Map((await tx.teamAdjust.findMany({ where: { month } })).map((a) => [a.staffId, a])), pieces = await piecesBetween(tx, people.map((s) => ({ staffId: s.person.id, from: s.from, to: s.to })));
  const placed = new Set((await tx.teamPlace.findMany({ select: { branchId: true } })).map((p) => p.branchId));
  const lines = people.map(({ person: p, ...span }): PayLine => {
    const f = p.file, fromDay = riyadhDay(span.from), records = (days.get(p.id)?.records ?? []).filter((r) => r.day >= fromDay);
    const absent = records.filter((r) => r.state === 'absent').map((r) => r.day);
    const said = { absentDays: absent.length, overtimeMinutes: records.reduce((sum, r) => sum + r.overtime, 0), lateDays: records.filter((r) => r.state === 'late').length, absent };
    const row = adjusts.get(p.id);
    const adjust: PayAdjust = row ? { absentDays: row.absentDays, overtimeMinutes: row.overtimeMinutes, added: row.added, addedWhy: row.addedWhy, taken: row.taken, takenWhy: row.takenWhy, noInstalment: row.noInstalment } : NO_ADJUST;
    const mine = leaves.filter((l) => l.staffId === p.id), advanceLeft = left.get(p.id) ?? 0;
    // A day of leave without pay on which they came to work isn't one; nor is one before they joined, or after they left.
    const came = new Set(records.filter((r) => r.inAt).map((r) => r.day)), here = { fromDay: f.joinedOn && f.joinedOn > first ? f.joinedOn : first, toDay: f.leftOn && f.leftOn < last ? f.leftOn : last };
    const away = (a: Day, b: Day) => mine.filter((l) => l.kind === 'unpaid').flatMap((l) => daysWithin(l, a, b)).filter((d) => !came.has(d) && d >= (f.joinedOn ?? d) && d <= (f.leftOn ?? d)).length;
    const service = serviceDays(month, f.joinedOn, f.leftOn), unpaidAhead = counted < last ? away(addDays(counted, 1), last) : 0;
    // What became of the days that were still to come when the month before was agreed to.
    const putRight = span.from < start ? away(fromDay, addDays(first, -1)) - span.unpaidAhead : 0;
    const figures = payOf({
      kind: f.pay, basic: f.basic, housing: f.housing, other: f.other, insurance: f.insurance, days: service + span.daysBefore, absentDays: adjust.absentDays ?? said.absentDays,
      unpaidDays: (service ? unpaidThirtieths(service, daysBetween(here.fromDay, here.toDay) + 1, away(first, last)) : 0) + putRight,
      overtimeMinutes: f.pay === 'piece' ? 0 : (adjust.overtimeMinutes ?? said.overtimeMinutes), pieces: Math.max(0, pieces.get(p.id) ?? 0), rate: f.rate ?? 0, added: adjust.added, taken: adjust.taken,
      advance: advanceLeft > 0 && f.advanceMonthly && !adjust.noInstalment ? { rest: advanceLeft, monthly: f.advanceMonthly, agreed: f.advanceAgreed } : null, on: first,
    });
    const sick = mine.filter((l) => l.kind === 'sick').reduce((sum, l) => sum + leaveDays(l), 0);
    const notes: PayNote[] = [
      ...(figures.tooMuch ? ['tooMuch' as const] : []), ...(f.pay === 'piece' && !f.rate ? ['noRate' as const] : []), ...(f.attends && !placed.has(p.branchId) ? ['noHours' as const] : []),
      ...(sick > SICK_FULL && mine.some((l) => l.kind === 'sick' && within(l, first, last) > 0) ? ['sick' as const] : []), ...(!f.idNumber ? ['noId' as const] : []), ...(!f.iban ? ['noIban' as const] : []),
    ];
    return { ...figures, staffId: p.id, nameAr: p.nameAr, nameEn: p.nameEn, kind: f.pay, adjust, said, countedFrom: span.from, countedTo: span.to, daysBefore: span.daysBefore, unpaidAhead, advanceLeft, notes };
  });
  return { lines: lines.filter((l) => l.days > 0 || l.gross > 0), empty: emptyDays([...days.values()]), since: from < riyadhMoment(addDays(first, -1)) ? riyadhDay(from) : null };
}

const within = (l: { fromDay: Day; toDay: Day }, from: Day, to: Day): number => Math.max(0, daysBetween(l.fromDay < from ? from : l.fromDay, l.toDay > to ? to : l.toDay) + 1);

interface Span {
  person: FiledPerson;
  from: Date;
  to: Date;
  daysBefore: number;
  unpaidAhead: number;
}

/**
 * From when to when each person's pieces, days and hours are this month's. A month agreed to before it was over left
 * what came after to the next: it is counted from that moment, and never twice. Who joined once it was agreed to has
 * their days of it here. After a month that wasn't paid through Khayt, it starts at the month's first day.
 */
async function spansOf(tx: TenantDb, people: readonly FiledPerson[], month: Month, now: Date): Promise<Span[]> {
  const start = riyadhMoment(firstOf(month)), end = riyadhMoment(firstOf(monthAfter(month))), to = now < end ? now : end, before = monthAfter(month, -1);
  const roll = await tx.teamPayroll.findFirst({ where: { undoneAt: null, month: before }, select: { payslips: { select: { staffId: true, countedTo: true, unpaidAhead: true } } } });
  return people.map((person): Span => {
    const slip = roll?.payslips.find((s) => s.staffId === person.id), { joinedOn, leftOn } = person.file;
    const late = roll && !slip && joinedOn && monthOf(joinedOn) === before ? joinedOn : null, from = slip?.countedTo ?? (late ? riyadhMoment(late) : start);
    return { person, from: from > to ? to : from, to, daysBefore: late ? serviceDays(before, late, leftOn) : 0, unpaidAhead: slip?.unpaidAhead ?? 0 };
  });
}

/** Of these people's days, those on which two or more were due at a branch and nobody came. */
function emptyDays(people: readonly Attendance[]): EmptyDays[] {
  const days = new Map<Day, Map<string, DayState[]>>();
  for (const { records, branches } of people) {
    records.forEach((r, i) => {
      if (r.state !== 'absent' && r.state !== 'present' && r.state !== 'late') return;
      const at = days.get(r.day) ?? new Map<string, DayState[]>(), branch = branches[i] ?? '';
      at.set(branch, [...(at.get(branch) ?? []), r.state]);
      days.set(r.day, at);
    });
  }
  const empty = (states: DayState[]) => states.length > 1 && states.every((s) => s === 'absent'), found = new Map<string | null, Day[]>();
  for (const [day, at] of days) {
    for (const branch of empty([...at.values()].flat()) ? [null] : [...at].filter(([, states]) => empty(states)).map(([id]) => id)) found.set(branch, [...(found.get(branch) ?? []), day]);
  }
  return [...found].flatMap(([branchId, list]) => stretchesOf(list).map((s) => ({ branchId, ...s }))).sort((a, b) => a.fromDay.localeCompare(b.fromDay));
}

export interface PaySums {
  gross: number;
  insurance: number;
  instalments: number;
  taken: number;
  net: number;
  shopInsurance: number;
}

const sumOf = (lines: readonly { gross: number; insurance: number; instalment: number; taken: number; net: number; shopInsurance: number }[]): PaySums =>
  lines.reduce((s, l) => ({ gross: s.gross + l.gross, insurance: s.insurance + l.insurance, instalments: s.instalments + l.instalment, taken: s.taken + l.taken, net: s.net + l.net, shopInsurance: s.shopInsurance + l.shopInsurance }), { gross: 0, insurance: 0, instalments: 0, taken: 0, net: 0, shopInsurance: 0 });

/** What the owner saw and agrees to: when a piece is finished in between, they see the new figures first. */
export const seenOf = (lines: readonly PayLine[]): string => lines.map((l) => `${l.staffId.slice(-6)}:${l.gross}:${l.net}`).join('.');

export interface SlipLine extends Omit<PayFigures, 'tooMuch'> {
  id: string;
  staffId: string;
  nameAr: string;
  nameEn: string | null;
  kind: PayKind;
  addedWhy: string | null;
  takenWhy: string | null;
  paidOn: Day | null;
  paidMethod: PaymentMethod | null;
}

export interface PayMonth {
  month: Month;
  today: Day;
  /** The months before, back to the first that can be; and the one after, up to this one */
  before: Month | null;
  after: Month | null;
  sums: PaySums;
  /** People who are with the shop and aren't here: without a file, or whose file says that they left */
  unfiled: number;
  /** `since`: the day the month before was agreed to, where that wasn't its last and left days to this one; `empty`: days nobody came, with the branch's name */
  draft: { lines: PayLine[]; seen: string; may: boolean; since: Day | null; empty: (EmptyDays & { nameAr: string | null; nameEn: string | null })[] } | null;
  approved: { id: string; approvedAt: Date; slips: SlipLine[]; mayUndo: boolean } | null;
  drawers: (BranchOption & { held: number | null })[];
}

const slipOf = (s: { pay: string; paidOn: Date | null; staff: { nameAr: string; nameEn: string | null } } & Omit<SlipLine, 'kind' | 'paidOn' | 'nameAr' | 'nameEn'>): SlipLine => {
  const { pay, paidOn, staff, ...rest } = s;
  return { ...rest, ...staff, kind: pay as PayKind, paidOn: paidOn && dayOf(paidOn) };
};

const SLIP_SELECT = {
  id: true, staffId: true, pay: true, days: true, basic: true, housing: true, other: true, pieces: true, rate: true, piecePay: true, overtimeMinutes: true, overtime: true, absentDays: true, absence: true, unpaidDays: true,
  unpaid: true, added: true, addedWhy: true, gross: true, insurance: true, insuranceRate: true, instalment: true, taken: true, takenWhy: true, net: true, shopInsurance: true, paidOn: true, paidMethod: true,
  staff: { select: { nameAr: true, nameEn: true } },
} as const;

export async function payMonth(viewer: Viewer, typed: string | null, now: Date = new Date()): Promise<PayMonth | null> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now), current = monthOf(today), month = typed ?? current, oldest = monthAfter(current, -MONTHS_BACK);
  if (!isMonth(month) || month > current || month < oldest) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const roll = await tx.teamPayroll.findFirst({ where: { month, undoneAt: null }, select: { id: true, approvedAt: true, payslips: { orderBy: [{ staff: { createdAt: 'asc' } }, { id: 'asc' }], select: SLIP_SELECT } } });
    const { lines, empty, since } = roll ? { lines: [], empty: [], since: null } : await draftOf(tx, month, now), slips = roll?.payslips.map(slipOf) ?? [];
    const branches = empty.some((e) => e.branchId) ? await tx.branch.findMany({ select: { id: true, nameAr: true, nameEn: true } }) : [];
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null, sums: sumOf(roll ? slips : lines),
      unfiled: unfiledOf(await loadPeople(tx, null), today),
      draft: roll ? null : {
        lines, seen: seenOf(lines), may: mayApprove(month, today) && lines.length > 0 && !lines.some((l) => l.tooMuch), since,
        empty: empty.map((e) => { const b = branches.find((x) => x.id === e.branchId); return { ...e, nameAr: b?.nameAr ?? null, nameEn: b?.nameEn ?? null }; }),
      },
      approved: roll && { id: roll.id, approvedAt: roll.approvedAt, slips, mayUndo: slips.every((s) => !s.paidOn) }, drawers: roll ? await drawersToPayFrom(tx) : [],
    };
  });
}

/* ------------------------------------------------------------------ Before it is agreed to */

export interface AdjustInput {
  /** Empty: as the attendance says */
  absentDays: string;
  overtimeHours: string;
  added: string;
  addedWhy: string;
  taken: string;
  takenWhy: string;
  noInstalment: boolean;
}

export type AdjustField = Exclude<keyof AdjustInput, 'noInstalment'>;
export type AdjustResult = { ok: true } | { ok: false; reason: 'notFound' | 'approved' } | { ok: false; reason: 'invalid'; problems: Partial<Record<AdjustField, 'required' | 'invalid' | 'tooLong'>> };

export const WHY_MAX = 80;
const HOURS_MAX = 200;

export async function saveAdjust(viewer: Viewer, staffId: string, month: string, input: AdjustInput, now: Date = new Date()): Promise<AdjustResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId) || !isMonth(month)) return { ok: false, reason: 'notFound' };
  const problems: Partial<Record<AdjustField, 'required' | 'invalid' | 'tooLong'>> = {};
  const days = toLatinDigits(input.absentDays).trim(), hours = toLatinDigits(input.overtimeHours).trim().replace('٫', '.');
  if (days && (!/^\d{1,2}$/.test(days) || Number(days) > 31)) problems.absentDays = 'invalid';
  if (hours && (!/^\d{1,3}(\.\d{1,2})?$/.test(hours) || Number(hours) > HOURS_MAX)) problems.overtimeHours = 'invalid';
  const money = (field: 'added' | 'taken', why: 'addedWhy' | 'takenWhy') => {
    const typed = input[field].trim(), reason = input[why].replace(/\s+/g, ' ').trim() || null;
    const { amount, problem } = typed && toLatinDigits(typed) !== '0' ? readAmount(typed, 100_000_00) : { amount: 0, problem: undefined };
    if (problem) problems[field] = 'invalid';
    if (amount && !reason) problems[why] = 'required';
    if (reason && reason.length > WHY_MAX) problems[why] = 'tooLong';
    return { amount, reason: amount ? reason : null };
  };
  const added = money('added', 'addedWhy'), taken = money('taken', 'takenWhy');
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return withTenant(viewer.tenantId, async (tx): Promise<AdjustResult> => {
    await assertModule(tx, 'team', now);
    await lockMonth(tx, month);
    if (!(await tx.teamFile.findFirst({ where: { staffId }, select: { id: true } }))) return { ok: false, reason: 'notFound' };
    if (await tx.teamPayroll.findFirst({ where: { month, undoneAt: null }, select: { id: true } })) return { ok: false, reason: 'approved' };
    const data = {
      absentDays: days ? Number(days) : null, overtimeMinutes: hours ? Math.round(Number(hours) * 60) : null, added: added.amount, addedWhy: added.reason, taken: taken.amount, takenWhy: taken.reason, noInstalment: input.noInstalment,
    };
    await tx.teamAdjust.upsert({ where: { tenantId_staffId_month: { tenantId: viewer.tenantId, staffId, month } }, create: { staffId, month, ...data }, update: data });
    // The reasons are typed about a person: the log has the figures alone.
    await audit(tx, { actorId: viewer.staffId, action: 'team.pay_changed', entity: 'staff', entityId: staffId, after: { month, absentDays: data.absentDays, overtimeMinutes: data.overtimeMinutes, added: data.added, taken: data.taken, noInstalment: data.noInstalment } });
    return { ok: true };
  });
}

/** One write about a month's pay at a time. */
export async function lockMonth(tx: TenantDb, month: Month): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('team.pay:' || app_current_tenant()::text), hashtext(${month}))`;
}

/* ------------------------------------------------------------------ Agreed to, and paid */

type Approved = { ok: true; id: string; net: number };
export type ApproveResult = Approved | { ok: false; reason: 'notFound' | 'early' | 'approved' | 'changed' | 'tooMuch' | 'nobody' } | SavedBefore<Approved>;

export async function approveMonth(viewer: Viewer, month: string, seen: string, send: Send | null = null, now: Date = new Date()): Promise<ApproveResult> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now);
  if (!isMonth(month) || month > monthOf(today) || month < monthAfter(monthOf(today), -MONTHS_BACK)) return { ok: false, reason: 'notFound' };
  if (!mayApprove(month, today)) return { ok: false, reason: 'early' };
  return saveOnce(viewer.tenantId, send, `team.pay:${month}`, async (tx): Promise<Exclude<ApproveResult, SavedBefore<Approved>>> => {
    await assertModule(tx, 'team', now);
    // The month before isn't taken back meanwhile: this one starts where it ended.
    await lockMonth(tx, monthAfter(month, -1));
    await lockMonth(tx, month);
    // Nobody's advance or file changes while the month's figures are kept.
    await tx.$queryRaw`SELECT id FROM team_files ORDER BY id FOR UPDATE`;
    if (await tx.teamPayroll.findFirst({ where: { month, undoneAt: null }, select: { id: true } })) return { ok: false, reason: 'approved' };
    const lines = await draftLines(tx, month, now);
    if (!lines.length) return { ok: false, reason: 'nobody' };
    if (lines.some((l) => l.tooMuch)) return { ok: false, reason: 'tooMuch' };
    if (seenOf(lines) !== seen) return { ok: false, reason: 'changed' };
    const sums = sumOf(lines), roll = await tx.teamPayroll.create({ data: { month, approvedAt: now, ...sums }, select: { id: true } });
    for (const l of lines) {
      const { tooMuch: _, ...figures } = pick(l), id = crypto.randomUUID();
      await tx.teamPayslip.create({ data: { id, payrollId: roll.id, staffId: l.staffId, pay: l.kind, ...figures, unpaidAhead: l.unpaidAhead, addedWhy: l.adjust.addedWhy, takenWhy: l.adjust.takenWhy, countedFrom: l.countedFrom, countedTo: l.countedTo } });
      if (l.instalment) await tx.teamAdvance.create({ data: { staffId: l.staffId, kind: 'instalment', amount: -l.instalment, day: dateOf(today), payslipId: id, byId: viewer.staffId, at: now } });
    }
    await emit(tx, 'wages.recorded', roll.id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.pay_approved', entity: 'team_payroll', entityId: roll.id, after: { month, people: lines.length, gross: sums.gross, net: sums.net } });
    return { ok: true, id: roll.id, net: sums.net };
  });
}

/** The figures of a line, without what the page shows beside them. */
function pick(l: PayLine): PayFigures {
  const { basic, housing, other, pieces, rate, piecePay, overtimeMinutes, overtime, absentDays, absence, unpaidDays, unpaid, added, gross, insurance, insuranceRate, instalment, taken, net, shopInsurance, days, tooMuch } = l;
  return { basic, housing, other, pieces, rate, piecePay, overtimeMinutes, overtime, absentDays, absence, unpaidDays, unpaid, added, gross, insurance, insuranceRate, instalment, taken, net, shopInsurance, days, tooMuch };
}

export type UndoPay = { ok: true; month: Month } | { ok: false; reason: 'notFound' | 'paid' | 'later' };

/**
 * The owner takes the month's pay back to change it: only while nobody was paid, and not before the next month's when
 * that was agreed to after it: it starts where this one ended, and a piece would be paid twice. The instalments go
 * back to the advances.
 */
export async function undoMonth(viewer: Viewer, id: string, now: Date = new Date()): Promise<UndoPay> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<UndoPay> => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamPayroll.findUnique({ where: { id }, select: { month: true } });
    if (!found) return { ok: false, reason: 'notFound' };
    await lockMonth(tx, found.month);
    await lockMonth(tx, monthAfter(found.month));
    const roll = await tx.teamPayroll.findUniqueOrThrow({ where: { id }, select: { undoneAt: true, approvedAt: true, payslips: { select: { id: true, paidAt: true } } } });
    if (roll.undoneAt) return { ok: true, month: found.month };
    if (roll.payslips.some((s) => s.paidAt)) return { ok: false, reason: 'paid' };
    if (await tx.teamPayroll.count({ where: { month: monthAfter(found.month), undoneAt: null, approvedAt: { gte: roll.approvedAt } } })) return { ok: false, reason: 'later' };
    const taken = await tx.teamAdvance.findMany({ where: { payslipId: { in: roll.payslips.map((s) => s.id) }, correctsId: null }, select: { id: true, staffId: true, amount: true, day: true, payslipId: true } });
    for (const { id: correctsId, amount, ...of } of taken) await tx.teamAdvance.create({ data: { ...of, kind: 'instalment', amount: -amount, correctsId, byId: viewer.staffId, at: now } });
    await tx.teamPayroll.update({ where: { id }, data: { undoneAt: now } });
    await emit(tx, 'wages.recorded', id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.pay_undone', entity: 'team_payroll', entityId: id, after: { month: found.month } });
    return { ok: true, month: found.month };
  });
}

type Paid = { ok: true; people: number; amount: number };
export type PayWagesResult =
  | Paid
  | { ok: false; reason: 'notFound' | 'nobody' }
  | { ok: false; reason: 'invalid'; problems: Omit<SourceProblems, 'from'> & { from?: 'required' | 'gone' } }
  | { ok: false; reason: 'notEnough'; held: number }
  | SavedBefore<Paid>;

/** These people were paid: by transfer, or in cash from a drawer, which gives each one's wage. Who was paid already stays as they were. */
export async function payWages(viewer: Viewer, id: string, input: { slips: readonly string[]; from: string; day: string }, send: Send | null = null, now: Date = new Date()): Promise<PayWagesResult> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const { data, problems } = readSource(input.from, input.day, riyadhDay(now));
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return saveOnce(viewer.tenantId, send, `team.wages:${id}`, async (tx): Promise<Exclude<PayWagesResult, SavedBefore<Paid>>> => {
    await assertModule(tx, 'team', now);
    const roll = await tx.teamPayroll.findFirst({ where: { id, undoneAt: null }, select: { month: true } });
    if (!roll) return { ok: false, reason: 'notFound' };
    await lockMonth(tx, roll.month);
    const slips = await tx.teamPayslip.findMany({ where: { payrollId: id, id: { in: input.slips.filter(isUuid) }, paidAt: null, payroll: { undoneAt: null } }, orderBy: { id: 'asc' }, select: { id: true, net: true, staff: { select: { nameAr: true, nameEn: true } } } });
    if (!slips.length) return { ok: false, reason: 'nobody' };
    const total = slips.reduce((sum, s) => sum + s.net, 0);
    if (data.branchId) {
      const drawer = isUuid(data.branchId) ? (await drawersToPayFrom(tx)).find((d) => d.id === data.branchId) : undefined;
      if (!drawer) return { ok: false, reason: 'invalid', problems: { from: 'gone' } };
      if (drawer.held !== null && total > drawer.held) return { ok: false, reason: 'notEnough', held: drawer.held };
    }
    for (const s of slips) {
      if (data.branchId && s.net) {
        const out = await payFromDrawer(tx, { branchId: data.branchId, amount: s.net, kind: 'wage', nameAr: s.staff.nameAr, nameEn: s.staff.nameEn, entityId: s.id, staffId: viewer.staffId, at: now });
        // Somebody took cash from the drawer since it was looked at: nobody is paid by halves.
        if (!out.ok) throw new Error('The drawer changed while the wages were paid from it');
      }
      await tx.teamPayslip.update({ where: { id: s.id }, data: { paidOn: dateOf(data.day), paidMethod: data.method, paidBranchId: data.branchId, paidAt: now } });
      await emit(tx, 'wages.paid', s.id, now);
    }
    await audit(tx, { actorId: viewer.staffId, action: 'team.wages_paid', entity: 'team_payroll', entityId: id, after: { month: roll.month, people: slips.length, amount: total, method: data.method, branchId: data.branchId } });
    return { ok: true, people: slips.length, amount: total };
  });
}

/** One of them wasn't paid after all: the drawer has its cash again. */
export async function undoWage(viewer: Viewer, slipId: string, now: Date = new Date()): Promise<{ ok: true; month: Month } | { ok: false; reason: 'notFound' }> {
  assertRunsPeople(viewer);
  if (!isUuid(slipId)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; month: Month } | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamPayslip.findUnique({ where: { id: slipId }, select: { payroll: { select: { month: true } } } });
    if (!found) return { ok: false, reason: 'notFound' };
    await lockMonth(tx, found.payroll.month);
    const slip = await tx.teamPayslip.findUniqueOrThrow({ where: { id: slipId }, select: { paidAt: true, paidBranchId: true, net: true, payrollId: true } });
    if (!slip.paidAt) return { ok: true, month: found.payroll.month };
    if (slip.paidBranchId) await putBackInDrawer(tx, { entityId: slipId, correctedBy: slipId, staffId: viewer.staffId, at: now });
    await tx.teamPayslip.update({ where: { id: slipId }, data: { paidOn: null, paidMethod: null, paidBranchId: null, paidAt: null } });
    await emit(tx, 'wages.paid', slipId, now);
    await audit(tx, { actorId: viewer.staffId, action: 'team.wage_undone', entity: 'team_payroll', entityId: slip.payrollId, after: { payslip: slipId, amount: slip.net } });
    return { ok: true, month: found.payroll.month };
  });
}

export interface SlipView extends SlipLine {
  month: Month;
  idNumber: string | null;
  joinedOn: Day | null;
  branchAr: string;
  branchEn: string | null;
  shopAr: string;
  shopEn: string | null;
  countedFrom: Date;
  countedTo: Date;
}

export async function payslipPage(viewer: Viewer, id: string, now: Date = new Date()): Promise<SlipView | null> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const s = await tx.teamPayslip.findFirst({ where: { id, payroll: { undoneAt: null } }, select: { ...SLIP_SELECT, countedFrom: true, countedTo: true, payroll: { select: { month: true } }, staff: { select: { nameAr: true, nameEn: true, branch: { select: { nameAr: true, nameEn: true } }, teamFile: { select: { idNumber: true, joinedOn: true } } } } } });
    if (!s) return null;
    const { payroll, staff: { branch, teamFile, ...staff }, ...rest } = s, shop = await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true } });
    return { ...slipOf({ ...rest, staff }), month: payroll.month, countedFrom: s.countedFrom, countedTo: s.countedTo, idNumber: teamFile?.idNumber ?? null, joinedOn: teamFile?.joinedOn ? dayOf(teamFile.joinedOn) : null, branchAr: branch.nameAr, branchEn: branch.nameEn, shopAr: shop.nameAr, shopEn: shop.nameEn };
  });
}

/**
 * The month's wages with the columns that banks and Mudad ask for in the wage protection file: the number of the
 * citizen's or the resident's identity, the basic wage, housing, what else was earned, what was taken off, and the net.
 * What an absence or leave without pay took is among what was taken off, so that every line adds up. Who was paid in
 * cash isn't in it: the bank would pay them again.
 */
export async function wageFile(viewer: Viewer, id: string, heads: readonly string[], nameOf: (ar: string, en: string | null) => string): Promise<{ month: Month; csv: string } | null> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team');
    const roll = await tx.teamPayroll.findFirst({
      where: { id, undoneAt: null },
      select: {
        month: true,
        payslips: { where: { OR: [{ paidMethod: null }, { paidMethod: { not: 'cash' } }] }, orderBy: [{ staff: { createdAt: 'asc' } }, { id: 'asc' }], select: { ...SLIP_SELECT, staff: { select: { nameAr: true, nameEn: true, teamFile: { select: { idNumber: true, iban: true } } } } } },
      },
    });
    if (!roll) return null;
    const rows = roll.payslips.map((s) => {
      // Days of leave given back are earned, not taken off.
      const more = s.other + s.piecePay + s.overtime + s.added + Math.max(0, -s.unpaid), less = s.absence + Math.max(0, s.unpaid) + s.insurance + s.instalment + s.taken;
      return [s.staff.teamFile?.idNumber ?? '', nameOf(s.staff.nameAr, s.staff.nameEn), s.staff.teamFile?.iban ?? '', sar(s.basic), sar(s.housing), sar(more), sar(less), sar(s.net)];
    });
    return { month: roll.month, csv: csvText([heads, ...rows]) };
  });
}
