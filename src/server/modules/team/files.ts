import 'server-only';
import { addDays, type Day, firstOf, isDay, type Month, monthAfter, monthOf, riyadhDay } from '@/domain/calendar';
import type { DayRecord } from '@/domain/modules/team/attendance';
import { readFile, type FileField, type FileInput, type FileProblem } from '@/domain/modules/team/file';
import { serviceAward } from '@/domain/modules/team/service';
import { PAPERS, paperState, type PaperKind, type PaperState } from '@/domain/modules/team/papers';
import { type PayTerms, sameTerms, startMonths, termsIn } from '@/domain/modules/team/terms';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { HAND_MAX_DAYS } from './attendance';
import { advancesLeft, attendanceOf, dateOf, dayOf, isFiled, leaveLeftOf, loadLeaves, loadMarks, loadPeople, lockPerson, worksOn, type FiledPerson, type LeaveRow, type MarkRow, type Person, type PersonFile } from './load';
import { lockMonth } from './pay';

/** The team as the owner's list shows it, and a person's own page. */

export interface PersonRow extends Omit<Person, 'file'> {
  branchAr: string;
  branchEn: string | null;
  file: PersonFile | null;
  advanceLeft: number;
  /** This month's days up to today, for the little calendar */
  month: DayRecord[];
  /** Their own page's link: none, sent and not opened yet, or in use */
  phone: 'none' | 'sent' | 'used';
}

export async function peopleList(viewer: Viewer, now: Date = new Date()): Promise<{ today: Day; people: PersonRow[] }> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const people = await loadPeople(tx, monthOf(today)), branches = new Map((await tx.branch.findMany({ select: { id: true, nameAr: true, nameEn: true } })).map((b) => [b.id, b]));
    const days = await attendanceOf(tx, people.filter(isFiled), firstOf(monthOf(today)), today, now), left = await advancesLeft(tx);
    const phones = new Map((await tx.teamPhone.findMany({ where: { revokedAt: null }, select: { staffId: true, acceptedAt: true } })).map((p) => [p.staffId, p.acceptedAt ? 'used' as const : 'sent' as const]));
    return {
      today,
      people: people.filter((p) => p.active || (left.get(p.id) ?? 0) > 0 || (p.file?.leftOn ?? '') >= firstOf(monthOf(today))).map((p) => ({
        ...p, branchAr: branches.get(p.branchId)?.nameAr ?? '', branchEn: branches.get(p.branchId)?.nameEn ?? null, advanceLeft: left.get(p.id) ?? 0, month: days.get(p.id)?.records ?? [], phone: phones.get(p.id) ?? 'none',
      })),
    };
  });
}

export interface PaperRow {
  kind: PaperKind;
  endsOn: Day;
  state: PaperState;
}

export interface PersonView extends PersonRow {
  today: Day;
  papers: PaperRow[];
  /** What was recorded lately, with what was taken out, the latest first; and how each of those days stands */
  marks: MarkRow[];
  days: DayRecord[];
  /** The day they first checked in; null: not yet */
  since: Day | null;
  /** The months a change of their pay may count from, the one proposed first; null: nothing was worked out by the file yet, so what is typed replaces it */
  payFrom: Month[] | null;
  leaves: LeaveRow[];
  leaveLeft: number | null;
  /** What they would be due if the contract ended today; null until the file says when they joined */
  service: { years: number; full: number; wage: number } | null;
  advances: { id: string; kind: 'given' | 'instalment' | 'back'; amount: number; day: Day; corrected: boolean; correction: boolean }[];
  payslips: { id: string; month: string; net: number; paidOn: Day | null }[];
}

export async function personPage(viewer: Viewer, id: string, now: Date = new Date()): Promise<PersonView | null> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return null;
  const today = riyadhDay(now), from = firstOf(monthOf(today));
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const [person] = await loadPeople(tx, monthOf(today), [id]);
    if (!person) return null;
    const branch = await tx.branch.findUniqueOrThrow({ where: { id: person.branchId }, select: { nameAr: true, nameEn: true } });
    // As far back as a day can be put right by hand.
    const since = addDays(today, -HAND_MAX_DAYS), days = isFiled(person) ? (await attendanceOf(tx, [person], since < from ? since : from, today, now)).get(id) : undefined;
    const leaves = await loadLeaves(tx, { staffId: id });
    const papers = await tx.teamPaper.findMany({ where: { staffId: id }, select: { kind: true, endsOn: true } });
    const phone = await tx.teamPhone.findFirst({ where: { staffId: id, revokedAt: null }, select: { acceptedAt: true } });
    const advances = await tx.teamAdvance.findMany({ where: { staffId: id }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { id: true, kind: true, amount: true, day: true, correctsId: true, correctedBy: { select: { id: true } } } });
    const slips = await tx.teamPayslip.findMany({ where: { staffId: id, payroll: { undoneAt: null } }, orderBy: { payroll: { month: 'desc' } }, select: { id: true, net: true, gross: true, paidOn: true, payroll: { select: { month: true } } } });
    const wage = person.file ? monthlyWage(person.file, slips) : 0;
    const award = person.file?.joinedOn ? serviceAward(wage, person.file.joinedOn, person.file.leftOn ?? today, 'ended') : null;
    return {
      ...person, today, branchAr: branch.nameAr, branchEn: branch.nameEn, month: days?.records.filter((r) => r.day >= from) ?? [], days: days?.records ?? [], since: days?.since ?? null, leaves,
      marks: (await loadMarks(tx, since, today, [id], true)).reverse(), payFrom: isFiled(person) ? await payStarts(tx, person, monthOf(today)) : null,
      leaveLeft: isFiled(person) ? leaveLeftOf(person, leaves, today) : null,
      papers: PAPERS.flatMap((kind) => papers.filter((p) => p.kind === kind).map((p) => ({ kind, endsOn: dayOf(p.endsOn), state: paperState(dayOf(p.endsOn), today) }))),
      phone: phone ? (phone.acceptedAt ? 'used' : 'sent') : 'none', advanceLeft: advances.reduce((sum, a) => sum + a.amount, 0), service: award && { years: award.years, full: award.full, wage },
      advances: advances.map((a) => ({ id: a.id, kind: a.kind as 'given' | 'instalment' | 'back', amount: a.amount, day: dayOf(a.day), corrected: a.correctedBy !== null, correction: a.correctsId !== null })),
      payslips: slips.map((s) => ({ id: s.id, month: s.payroll.month, net: s.net, paidOn: s.paidOn && dayOf(s.paidOn) })),
    };
  });
}

/**
 * The months a change of somebody's pay may count from (decision 484), the one proposed first. Null until their file
 * was used: made this month, with no pay of theirs agreed to, what is typed puts right what was typed before.
 */
async function payStarts(tx: TenantDb, p: FiledPerson, month: Month): Promise<Month[] | null> {
  const used = monthOf(p.file.madeOn) < month || p.file.old.length > 0 || (await tx.teamPayslip.count({ where: { staffId: p.id, payroll: { undoneAt: null } } })) > 0;
  if (!used) return null;
  const agreed = await tx.teamPayroll.findMany({ where: { undoneAt: null, month: { gte: monthAfter(month, -1) } }, select: { month: true } });
  return startMonths(month, agreed.map((r) => r.month), p.file.old);
}

/** The wage a leaver's award is worked on: the fixed one, and for someone paid by the piece the average of their last three payslips' pieces. */
export function monthlyWage(file: PersonFile, slips: readonly { gross: number; piecePay?: number }[]): number {
  const fixed = file.basic + file.housing + file.other;
  if (file.pay !== 'piece' || !slips.length) return fixed;
  const last = slips.slice(0, 3);
  return Math.max(fixed, Math.round(last.reduce((sum, s) => sum + s.gross, 0) / last.length));
}

export type PaperInput = Partial<Record<PaperKind, string>>;
export type SaveFileResult =
  | { ok: true }
  | { ok: false; reason: 'notFound' }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<FileField, FileProblem>>; papers: Partial<Record<PaperKind, 'invalid'>> };

/** A person's file and the days their papers end, saved together. */
export async function savePerson(viewer: Viewer, id: string, input: FileInput, papers: PaperInput, now: Date = new Date()): Promise<SaveFileResult> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const today = riyadhDay(now), month = monthOf(today), { data, problems } = readFile(input, today);
  const wrong: Partial<Record<PaperKind, 'invalid'>> = {};
  for (const kind of PAPERS) if (papers[kind] && !isDay(papers[kind])) wrong[kind] = 'invalid';
  if (Object.keys(problems).length || Object.keys(wrong).length) return { ok: false, reason: 'invalid', problems, papers: wrong };
  return withTenant(viewer.tenantId, async (tx): Promise<SaveFileResult> => {
    await assertModule(tx, 'team', now);
    // A month isn't agreed to while its wages change, and nobody else saves the same file.
    for (const m of [monthAfter(month, -1), month, monthAfter(month)]) await lockMonth(tx, m);
    await lockPerson(tx, id);
    const [person] = await loadPeople(tx, month, [id]);
    if (!person) return { ok: false, reason: 'notFound' };
    const { leaveLeft, joinedOn, leftOn, rate, ...rest } = data;
    const starts = isFiled(person) ? await payStarts(tx, person, month) : null, start = input.payFrom ? starts?.find((m) => m === input.payFrom) : starts?.[0];
    if (starts && !start) return { ok: false, reason: 'invalid', problems: { payFrom: 'invalid' }, papers: {} };
    // The leave left is of the day it was typed: saved again as it was, it stays of that day.
    const same = person.file?.opening && leaveLeft === person.file.opening.days;
    const row = {
      ...rest, joinedOn: joinedOn && dateOf(joinedOn), leftOn: leftOn && dateOf(leftOn),
      // Followed again: from the day they check in after today.
      ...(person.file && !person.file.attends && rest.attends && { attendsFrom: dateOf(today) }),
      ...(!same && { leaveHalves: leaveLeft === null ? null : Math.round(leaveLeft * 2), leaveOn: leaveLeft === null ? null : dateOf(today) }),
    };
    const file = person.file ? await tx.teamFile.update({ where: { tenantId_staffId: { tenantId: viewer.tenantId, staffId: id } }, data: row, select: { id: true } }) : await tx.teamFile.create({ data: { staffId: id, ...row }, select: { id: true } });
    if (rate !== null) await tx.staff.update({ where: { id }, data: { pieceRate: rate } });
    if (person.file && start) await keepTerms(tx, id, person.file, { ...rest, rate: rate ?? person.file.last.rate }, monthAfter(start, -1));
    for (const kind of PAPERS) {
      const endsOn = papers[kind];
      if (endsOn === undefined) continue;
      const where = { tenantId_staffId_kind: { tenantId: viewer.tenantId, staffId: id, kind } };
      if (endsOn) await tx.teamPaper.upsert({ where, create: { staffId: id, kind, endsOn: dateOf(endsOn) }, update: { endsOn: dateOf(endsOn) } });
      else await tx.teamPaper.deleteMany({ where: { staffId: id, kind } });
    }
    // Which of a person's details changed is their business: the log says that the file was, and no more.
    await audit(tx, { actorId: viewer.staffId, action: person.file ? 'team.file_changed' : 'team.file_made', entity: 'staff', entityId: id, after: { file: file.id } });
    return { ok: true };
  });
}

/** The months up to one keep how they were paid then; from the next on, what was typed holds. */
async function keepTerms(tx: TenantDb, staffId: string, file: PersonFile, typed: PayTerms, until: Month): Promise<void> {
  const { pay, basic, housing, other, insurance, rate } = termsIn(file.last, file.old, until), was = { pay, basic, housing, other, insurance, rate };
  await tx.teamOldPay.deleteMany({ where: { staffId, untilMonth: { gte: until } } });
  if (!sameTerms(was, typed)) await tx.teamOldPay.create({ data: { staffId, untilMonth: until, ...was } });
}

/**
 * The base switched somebody of the team off, or on again: their file says so too, or they would be paid and counted
 * absent on. Off without a day they left: today. On again in the same month: they didn't leave.
 */
export async function personChanged(tx: TenantDb, staffId: string, active: boolean, actorId: string, now: Date): Promise<void> {
  if (!(await lockPerson(tx, staffId))) return;
  const [person] = (await loadPeople(tx, null, [staffId])).filter(isFiled), today = riyadhDay(now);
  if (!person) return;
  const { joinedOn, leftOn } = person.file;
  const left = active ? (leftOn && leftOn <= today && monthOf(leftOn) === monthOf(today) ? null : leftOn) : (leftOn ?? (joinedOn && joinedOn > today ? null : today));
  if (left === leftOn) return;
  const { id } = await tx.teamFile.findFirstOrThrow({ where: { staffId }, select: { id: true } });
  await tx.teamFile.update({ where: { id }, data: { leftOn: left && dateOf(left) } });
  await audit(tx, { actorId, action: 'team.file_changed', entity: 'staff', entityId: staffId, after: { file: id } });
}

export interface PapersBoard {
  today: Day;
  people: { id: string; nameAr: string; nameEn: string | null; foreign: boolean; papers: PaperRow[] }[];
}

/** Everybody's papers: those who are with the shop. */
export async function papersBoard(viewer: Viewer, now: Date = new Date()): Promise<PapersBoard> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const papers = await tx.teamPaper.findMany({ select: { staffId: true, kind: true, endsOn: true } });
    const people = (await loadPeople(tx, null)).filter((p) => worksOn(p, today));
    return {
      today,
      people: people.map((p) => ({
        id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, foreign: p.file?.insurance === 'foreign',
        papers: PAPERS.flatMap((kind) => papers.filter((x) => x.staffId === p.id && x.kind === kind).map((x) => ({ kind, endsOn: dayOf(x.endsOn), state: paperState(dayOf(x.endsOn), today) }))),
      })),
    };
  });
}
