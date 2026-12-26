import 'server-only';
import { isDay, riyadhDay, type Day } from '@/domain/calendar';
import type { DayRecord } from '@/domain/modules/team/attendance';
import { readFile, type FileField, type FileInput, type FileProblem } from '@/domain/modules/team/file';
import { serviceAward } from '@/domain/modules/team/service';
import { firstOf, monthOf } from '@/domain/modules/team/pay';
import { PAPERS, paperState, type PaperKind, type PaperState } from '@/domain/modules/team/papers';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { advancesLeft, attendanceOf, dateOf, dayOf, isFiled, leaveLeftOf, loadLeaves, loadPeople, worksOn, type LeaveRow, type MarkRow, type Person, type PersonFile } from './load';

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
    const people = await loadPeople(tx), branches = new Map((await tx.branch.findMany({ select: { id: true, nameAr: true, nameEn: true } })).map((b) => [b.id, b]));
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
  marks: MarkRow[];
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
    const [person] = await loadPeople(tx, [id]);
    if (!person) return null;
    const branch = await tx.branch.findUniqueOrThrow({ where: { id: person.branchId }, select: { nameAr: true, nameEn: true } });
    const days = isFiled(person) ? (await attendanceOf(tx, [person], from, today, now)).get(id) : undefined;
    const leaves = await loadLeaves(tx, { staffId: id });
    const papers = await tx.teamPaper.findMany({ where: { staffId: id }, select: { kind: true, endsOn: true } });
    const phone = await tx.teamPhone.findFirst({ where: { staffId: id, revokedAt: null }, select: { acceptedAt: true } });
    const advances = await tx.teamAdvance.findMany({ where: { staffId: id }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { id: true, kind: true, amount: true, day: true, correctsId: true, correctedBy: { select: { id: true } } } });
    const slips = await tx.teamPayslip.findMany({ where: { staffId: id, payroll: { undoneAt: null } }, orderBy: { payroll: { month: 'desc' } }, select: { id: true, net: true, gross: true, paidOn: true, payroll: { select: { month: true } } } });
    const wage = person.file ? monthlyWage(person.file, slips) : 0;
    const award = person.file?.joinedOn ? serviceAward(wage, person.file.joinedOn, person.file.leftOn ?? today, 'ended') : null;
    return {
      ...person, today, branchAr: branch.nameAr, branchEn: branch.nameEn, month: days?.records ?? [], marks: days?.marks ?? [], leaves, leaveLeft: isFiled(person) ? leaveLeftOf(person, leaves, today) : null,
      papers: PAPERS.flatMap((kind) => papers.filter((p) => p.kind === kind).map((p) => ({ kind, endsOn: dayOf(p.endsOn), state: paperState(dayOf(p.endsOn), today) }))),
      phone: phone ? (phone.acceptedAt ? 'used' : 'sent') : 'none', advanceLeft: advances.reduce((sum, a) => sum + a.amount, 0), service: award && { years: award.years, full: award.full, wage },
      advances: advances.map((a) => ({ id: a.id, kind: a.kind as 'given' | 'instalment' | 'back', amount: a.amount, day: dayOf(a.day), corrected: a.correctedBy !== null, correction: a.correctsId !== null })),
      payslips: slips.map((s) => ({ id: s.id, month: s.payroll.month, net: s.net, paidOn: s.paidOn && dayOf(s.paidOn) })),
    };
  });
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
  const today = riyadhDay(now), { data, problems } = readFile(input, today);
  const wrong: Partial<Record<PaperKind, 'invalid'>> = {};
  for (const kind of PAPERS) if (papers[kind] && !isDay(papers[kind])) wrong[kind] = 'invalid';
  if (Object.keys(problems).length || Object.keys(wrong).length) return { ok: false, reason: 'invalid', problems, papers: wrong };
  return withTenant(viewer.tenantId, async (tx): Promise<SaveFileResult> => {
    await assertModule(tx, 'team', now);
    const [person] = await loadPeople(tx, [id]);
    if (!person) return { ok: false, reason: 'notFound' };
    const { leaveLeft, joinedOn, leftOn, ...rest } = data;
    // The leave left is of the day it was typed: saved again as it was, it stays of that day.
    const same = person.file?.opening && leaveLeft === person.file.opening.days;
    const row = {
      ...rest, joinedOn: joinedOn && dateOf(joinedOn), leftOn: leftOn && dateOf(leftOn),
      ...(!same && { leaveHalves: leaveLeft === null ? null : Math.round(leaveLeft * 2), leaveOn: leaveLeft === null ? null : dateOf(today) }),
    };
    const file = person.file ? await tx.teamFile.update({ where: { tenantId_staffId: { tenantId: viewer.tenantId, staffId: id } }, data: row, select: { id: true } }) : await tx.teamFile.create({ data: { staffId: id, ...row }, select: { id: true } });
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
    const people = (await loadPeople(tx)).filter((p) => worksOn(p, today));
    return {
      today,
      people: people.map((p) => ({
        id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, foreign: p.file?.insurance === 'foreign',
        papers: PAPERS.flatMap((kind) => papers.filter((x) => x.staffId === p.id && x.kind === kind).map((x) => ({ kind, endsOn: dayOf(x.endsOn), state: paperState(dayOf(x.endsOn), today) }))),
      })),
    };
  });
}
