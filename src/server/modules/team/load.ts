import 'server-only';
import { riyadhDay, type Day, type Weekday } from '@/domain/calendar';
import { dayRecord, RADIUS_DEFAULT, type DayRecord, type MarkKind } from '@/domain/modules/team/attendance';
import { isWorkerLanguage, type WorkerLanguage } from '@/domain/modules/team/file';
import { GRACE_DEFAULT, planOf, type DayPlan, type Period, type PlaceHours } from '@/domain/modules/team/hours';
import { isInsurance, type Insurance } from '@/domain/modules/team/insurance';
import { daysWithin, leaveLeft, type LeaveKind } from '@/domain/modules/team/leave';
import type { PayKind } from '@/domain/modules/team/pay';
import type { Role } from '@/domain/roles';
import { db } from '../../db';
import type { TenantDb } from '../../tenant';

/*
 * People's rows as its rules read them. A person here is one of the base's staff that the owner made a file for:
 * without one they aren't paid or followed by Khayt, and the owner themselves has none.
 */

/** A day as stored in a date column, and back. */
export const dateOf = (day: Day): Date => new Date(`${day}T00:00:00.000Z`);
export const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/** One write about a person at a time: their advances, their pay, their marks. */
export async function lockPerson(tx: TenantDb, staffId: string): Promise<boolean> {
  return (await tx.$queryRaw<unknown[]>`SELECT id FROM team_files WHERE staff_id = ${staffId}::uuid FOR UPDATE`).length > 0;
}

export interface Person {
  id: string;
  nameAr: string;
  nameEn: string | null;
  role: Role;
  branchId: string;
  mobile: string | null;
  active: boolean;
  dailyCapacity: number | null;
  /** Halalas for a piece, as the base's Team page says it */
  pieceRate: number | null;
  file: PersonFile | null;
}

export interface PersonFile {
  idNumber: string | null;
  iban: string | null;
  joinedOn: Day | null;
  leftOn: Day | null;
  pay: PayKind;
  basic: number;
  housing: number;
  other: number;
  insurance: Insurance;
  attends: boolean;
  language: WorkerLanguage;
  opening: { days: number; on: Day } | null;
  advanceMonthly: number | null;
  advanceAgreed: boolean;
}

/** The team without its owners, the longest with the shop first. `ids`: only these. */
export async function loadPeople(tx: TenantDb, ids?: readonly string[]): Promise<Person[]> {
  const rows = await tx.staff.findMany({
    where: { role: { not: 'owner' }, ...(ids && { id: { in: [...ids] } }) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, nameAr: true, nameEn: true, role: true, branchId: true, mobile: true, active: true, dailyCapacity: true, pieceRate: true, teamFile: true },
  });
  return rows.map(({ teamFile: f, ...s }) => ({
    ...s,
    file: f && {
      idNumber: f.idNumber, iban: f.iban, joinedOn: f.joinedOn && dayOf(f.joinedOn), leftOn: f.leftOn && dayOf(f.leftOn), pay: f.pay as PayKind, basic: f.basic, housing: f.housing, other: f.other,
      insurance: isInsurance(f.insurance) ? f.insurance : 'none', attends: f.attends, language: isWorkerLanguage(f.language) ? f.language : 'ar',
      opening: f.leaveHalves !== null && f.leaveOn ? { days: f.leaveHalves / 2, on: dayOf(f.leaveOn) } : null, advanceMonthly: f.advanceMonthly, advanceAgreed: f.advanceAgreed,
    },
  }));
}

export type FiledPerson = Person & { file: PersonFile };
export const isFiled = (p: Person): p is FiledPerson => p.file !== null;

/** They were with the shop on that day. */
export function worksOn(p: { active: boolean; file: PersonFile | null }, day: Day): boolean {
  const f = p.file;
  return Boolean(f) && (p.active || Boolean(f?.leftOn)) && (!f?.joinedOn || f.joinedOn <= day) && (!f?.leftOn || f.leftOn >= day);
}

export interface Place extends PlaceHours {
  branchId: string;
  spot: { lat: number; lng: number } | null;
  radius: number;
}

export async function loadPlaces(tx: TenantDb): Promise<Map<string, Place>> {
  const rows = await tx.teamPlace.findMany();
  return new Map(rows.map((r) => [r.branchId, {
    branchId: r.branchId, spot: r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null, radius: r.radius, periods: r.hours as unknown as Period[], ramadan: r.ramadan as unknown as Period[] | null,
    offDays: r.offDays as Weekday[], grace: r.grace,
  }]));
}

export const NO_PLACE = { radius: RADIUS_DEFAULT, grace: GRACE_DEFAULT } as const;

/** Whether a day is of Ramadan, from the table of Hijri months that every shop shares. */
export async function ramadanDays(from: Day, to: Day): Promise<(day: Day) => boolean> {
  const months = await db().hijriMonth.findMany({ where: { month: { in: [9, 10] } }, orderBy: { startsOn: 'asc' } });
  const spans = months.filter((m) => m.month === 9).map((m) => ({ from: dayOf(m.startsOn), to: dayOf(months.find((x) => x.year === m.year && x.month === 10)?.startsOn ?? m.startsOn) }));
  const near = spans.filter((s) => s.to > from && s.from <= to);
  return (day) => near.some((s) => day >= s.from && day < s.to);
}

export interface MarkRow {
  id: string;
  staffId: string;
  kind: MarkKind;
  at: Date;
  day: Day;
  via: 'phone' | 'pin' | 'tablet' | 'hand';
  distance: number | null;
}

export async function loadMarks(tx: TenantDb, from: Day, to: Day, staffIds?: readonly string[]): Promise<MarkRow[]> {
  const rows = await tx.teamMark.findMany({
    where: { undoneAt: null, day: { gte: dateOf(from), lte: dateOf(to) }, ...(staffIds && { staffId: { in: [...staffIds] } }) }, orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: { id: true, staffId: true, kind: true, at: true, day: true, via: true, distance: true },
  });
  return rows.map((r) => ({ ...r, kind: r.kind as MarkKind, via: r.via as MarkRow['via'], day: dayOf(r.day) }));
}

export interface LeaveRow {
  id: string;
  staffId: string;
  kind: LeaveKind;
  fromDay: Day;
  toDay: Day;
  state: 'asked' | 'agreed' | 'refused' | 'cancelled';
  byWorker: boolean;
  createdAt: Date;
}

/** Leave that touches these days, or all of it; `state` narrows it. */
export async function loadLeaves(tx: TenantDb, where: { from?: Day; to?: Day; staffId?: string; state?: LeaveRow['state'] } = {}): Promise<LeaveRow[]> {
  const rows = await tx.teamLeave.findMany({
    where: { ...(where.from && { toDay: { gte: dateOf(where.from) } }), ...(where.to && { fromDay: { lte: dateOf(where.to) } }), ...(where.staffId && { staffId: where.staffId }), ...(where.state && { state: where.state }) },
    orderBy: [{ fromDay: 'desc' }, { id: 'desc' }], select: { id: true, staffId: true, kind: true, fromDay: true, toDay: true, state: true, byWorker: true, createdAt: true },
  });
  return rows.map((r) => ({ ...r, kind: r.kind as LeaveKind, state: r.state as LeaveRow['state'], fromDay: dayOf(r.fromDay), toDay: dayOf(r.toDay) }));
}

/** The yearly leave left to each of these people today. */
export function leaveLeftOf(p: FiledPerson, leaves: readonly LeaveRow[], today: Day): number | null {
  return leaveLeft({ joinedOn: p.file.joinedOn, opening: p.file.opening, taken: leaves.filter((l) => l.staffId === p.id && l.state === 'agreed' && l.kind === 'annual') }, today);
}

/** The days of these people between two days, each judged by its branch's hours. */
export async function attendanceOf(tx: TenantDb, people: readonly FiledPerson[], from: Day, to: Day, now: Date): Promise<Map<string, { records: DayRecord[]; marks: MarkRow[] }>> {
  const ids = people.map((p) => p.id), today = riyadhDay(now);
  const [marks, leaves, places, ramadan, since] = [await loadMarks(tx, from, to, ids), await loadLeaves(tx, { from, to, state: 'agreed' }), await loadPlaces(tx), await ramadanDays(from, to), await followedSince(tx)];
  const days = daysWithin({ fromDay: from, toDay: to }, from, to);
  const plans = new Map<string, DayPlan | null>();
  const planAt = (branchId: string, day: Day) => {
    const key = `${branchId} ${day}`;
    if (!plans.has(key)) plans.set(key, planOf(places.get(branchId) ?? null, day, ramadan(day)));
    return plans.get(key) ?? null;
  };
  return new Map(people.map((p) => {
    const mine = marks.filter((m) => m.staffId === p.id), off = leaves.filter((l) => l.staffId === p.id);
    const records = days.map((day) => dayRecord({
      day, plan: planAt(p.branchId, day), marks: mine.filter((m) => m.day === day), leave: off.some((l) => l.fromDay <= day && l.toDay >= day),
      followed: p.file.attends && worksOn(p, day) && since !== null && day >= since, grace: places.get(p.branchId)?.grace ?? GRACE_DEFAULT,
    }, today, now));
    return [p.id, { records, marks: mine }];
  }));
}

/** The shop's first day of attendance: the day of its first mark. Before it nobody was absent, whatever the hours say. */
export async function followedSince(tx: TenantDb): Promise<Day | null> {
  const first = await tx.teamMark.findFirst({ where: { undoneAt: null }, orderBy: { day: 'asc' }, select: { day: true } });
  return first && dayOf(first.day);
}

/** What is left of each person's advances. */
export async function advancesLeft(tx: TenantDb): Promise<Map<string, number>> {
  const sums = await tx.teamAdvance.groupBy({ by: ['staffId'], _sum: { amount: true } });
  return new Map(sums.map((s) => [s.staffId, s._sum.amount ?? 0]));
}

/** The pieces each of these people finished between two moments, by the stages of the workshop's timeline: a stage done again after rework isn't counted twice (decision 452). */
export async function piecesBetween(tx: TenantDb, spans: readonly { staffId: string; from: Date; to: Date }[]): Promise<Map<string, number>> {
  if (!spans.length) return new Map();
  const from = new Date(Math.min(...spans.map((s) => s.from.getTime()))), to = new Date(Math.max(...spans.map((s) => s.to.getTime())));
  const done = await tx.orderEvent.findMany({ where: { kind: 'stage_done', workerId: { in: spans.map((s) => s.staffId) }, at: { gte: from, lt: to } }, select: { workerId: true, at: true, item: { select: { quantity: true } } } });
  const count = new Map(spans.map((s) => [s.staffId, 0]));
  for (const s of spans) for (const e of done) if (e.workerId === s.staffId && e.at >= s.from && e.at < s.to) count.set(s.staffId, (count.get(s.staffId) ?? 0) + (e.item?.quantity ?? 0));
  return count;
}
