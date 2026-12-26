import 'server-only';
import { addDays, daysBetween, isDay, parseTime, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { dayOfMark, type DayRecord, type MarkKind } from '@/domain/modules/team/attendance';
import type { ClosureKind } from '@/domain/modules/team/closures';
import type { Period } from '@/domain/modules/team/hours';
import type { Role } from '@/domain/roles';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { attendanceOf, dateOf, dayOf, isFiled, loadPeople, loadPlaces, lockPerson, plansOf, ramadanDays, unfiledOf, worksOn, type MarkRow, type Place } from './load';

/*
 * Who came in and who went out (decisions 448 to 451): from their own phone inside the zone, on the workshop's
 * tablet, or put in by the owner, whose name stays on it.
 */

/** How far back a day can be put right by hand. */
export const HAND_MAX_DAYS = 45;

export interface TodayPerson {
  id: string;
  nameAr: string;
  nameEn: string | null;
  role: Role;
  attends: boolean;
  /** They hadn't checked in even once by that day: nothing is asked of them yet */
  unbegun: boolean;
  record: DayRecord;
  marks: MarkRow[];
}

export interface TodayBoard {
  day: Day;
  today: Day;
  /** The day is of Ramadan */
  ramadan: boolean;
  /** `periods`: the hours it had that day */
  branches: { id: string; nameAr: string; nameEn: string | null; place: Place | null; periods: readonly Period[] | null; closed: ClosureKind | null; people: TodayPerson[] }[];
  /** People of the team without a file yet, or whose file says that they left */
  unfiled: number;
}

export async function dayBoard(viewer: Viewer, typedDay: string | null, now: Date = new Date()): Promise<TodayBoard> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now), day = typedDay && isDay(typedDay) && typedDay <= today ? typedDay : today;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const people = await loadPeople(tx, null), here = people.filter(isFiled).filter((p) => worksOn(p, day));
    const days = await attendanceOf(tx, here, day, day, now), places = await loadPlaces(tx), planned = await plansOf(tx, day, day);
    const branches = await tx.branch.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
    return {
      day, today, ramadan: (await ramadanDays(day, day))(day), unfiled: unfiledOf(people, today),
      branches: branches.map((b) => ({
        ...b, place: places.get(b.id) ?? null, periods: planned(b.id, day).periods, closed: planned(b.id, day).closed,
        people: here.flatMap((p) => {
          const of = days.get(p.id), record = of?.records[0];
          if (!record || of.branches[0] !== b.id) return [];
          return [{ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, role: p.role, attends: p.file.attends, unbegun: p.file.attends && (of.since === null || of.since > day), record, marks: of.marks }];
        }),
      })).filter((b) => b.people.length),
    };
  });
}

export interface NewMark {
  staffId: string;
  branchId: string;
  kind: MarkKind;
  at: Date;
  via: MarkRow['via'];
  distance?: number | null;
  accuracy?: number | null;
  byId?: string | null;
}

/** Pressed twice within a minute, it is one. */
const TWICE_MS = 60_000;

/**
 * Writes a mark, with the person's row held. The working day it belongs to is worked out from their mark before it
 * and the branch's hours, unless the owner says it. Null: the same mark was there already.
 */
export async function addMark(tx: TenantDb, mark: NewMark, day?: Day): Promise<{ id: string; day: Day } | null> {
  const row = await tx.teamMark.findFirst({ where: { staffId: mark.staffId, undoneAt: null, at: { lte: mark.at } }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { kind: true, at: true, day: true } });
  const last = row && { kind: row.kind as MarkKind, at: row.at, day: dayOf(row.day) };
  if (last && last.kind === mark.kind && mark.via !== 'hand' && mark.at.getTime() - last.at.getTime() < TWICE_MS) return null;
  if (!day) {
    const calendarDay = riyadhDay(mark.at), before = addDays(calendarDay, -1);
    day = dayOfMark(mark, calendarDay, { day: before, plan: (await plansOf(tx, before, before))(mark.branchId, before).plan }, last);
  }
  const { id } = await tx.teamMark.create({ data: { ...mark, day: dateOf(day) }, select: { id: true } });
  return { id, day };
}

export type HandResult = { ok: true } | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; field: 'day' | 'time'; problem: 'invalid' | 'future' | 'tooOld' };

/** The owner puts in a mark that somebody missed, or that they made elsewhere. */
export async function markByHand(viewer: Viewer, staffId: string, input: { kind: string; day: string; time: string }, now: Date = new Date()): Promise<HandResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId) || (input.kind !== 'in' && input.kind !== 'out')) return { ok: false, reason: 'notFound' };
  const today = riyadhDay(now), time = parseTime(input.time), kind = input.kind, day = input.day;
  if (!isDay(day)) return { ok: false, reason: 'invalid', field: 'day', problem: 'invalid' };
  if (day > today) return { ok: false, reason: 'invalid', field: 'day', problem: 'future' };
  if (daysBetween(day, today) > HAND_MAX_DAYS) return { ok: false, reason: 'invalid', field: 'day', problem: 'tooOld' };
  if (!time) return { ok: false, reason: 'invalid', field: 'time', problem: 'invalid' };
  return withTenant(viewer.tenantId, async (tx): Promise<HandResult> => {
    await assertModule(tx, 'team', now);
    if (!(await lockPerson(tx, staffId))) return { ok: false, reason: 'notFound' };
    const [person] = await loadPeople(tx, null, [staffId]);
    if (!person) return { ok: false, reason: 'notFound' };
    // Going out after midnight is still of the day they came in on.
    const marks = await tx.teamMark.findMany({ where: { staffId, undoneAt: null, day: dateOf(day), kind: 'in' }, orderBy: { at: 'asc' }, select: { at: true }, take: 1 });
    const typed = riyadhMoment(day, time), at = kind === 'out' && marks[0] && typed < marks[0].at ? riyadhMoment(addDays(day, 1), time) : typed;
    if (at > now) return { ok: false, reason: 'invalid', field: 'time', problem: 'future' };
    const mark = await addMark(tx, { staffId, branchId: person.branchId, kind, at, via: 'hand', byId: viewer.staffId }, day);
    if (mark) await audit(tx, { actorId: viewer.staffId, action: 'team.marked', entity: 'staff', entityId: staffId, after: { kind, day, time, mark: mark.id } });
    return { ok: true };
  });
}

/** A mark that was wrong: taken out, never deleted. */
export async function undoMark(viewer: Viewer, id: string, now: Date = new Date()): Promise<boolean> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const mark = await tx.teamMark.findUnique({ where: { id }, select: { staffId: true, kind: true, at: true, day: true, undoneAt: true } });
    if (!mark) return false;
    if (mark.undoneAt) return true;
    await tx.teamMark.update({ where: { id }, data: { undoneAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'team.mark_undone', entity: 'staff', entityId: mark.staffId, after: { kind: mark.kind, day: dayOf(mark.day), mark: id } });
    return true;
  });
}
