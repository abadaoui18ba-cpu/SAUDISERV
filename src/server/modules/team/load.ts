import 'server-only';
import { addDays, riyadhDay, type Day, type Month, type Weekday } from '@/domain/calendar';
import { dayRecord, RADIUS_DEFAULT, type DayRecord, type MarkKind } from '@/domain/modules/team/attendance';
import type { Closed, ClosureKind } from '@/domain/modules/team/closures';
import { isWorkerLanguage, type WorkerLanguage } from '@/domain/modules/team/file';
import { GRACE_DEFAULT, hoursOn, periodsOn, planOf, type DayPlan, type OldHours, type Period, type PlaceHours } from '@/domain/modules/team/hours';
import { isInsurance } from '@/domain/modules/team/insurance';
import { daysWithin, leaveLeft, type LeaveKind } from '@/domain/modules/team/leave';
import type { PayKind } from '@/domain/modules/team/pay';
import { stagesOwed, type StageEvent } from '@/domain/modules/team/pieces';
import { type OldTerms, type PayTerms, termsIn } from '@/domain/modules/team/terms';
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
  file: PersonFile | null;
}

/** How they are paid is that of the month asked about; `last` is what was typed last, which may wait for the next month. */
export interface PersonFile extends PayTerms {
  last: PayTerms;
  /** What it was before, in the order of its months */
  old: OldTerms[];
  idNumber: string | null;
  iban: string | null;
  joinedOn: Day | null;
  leftOn: Day | null;
  attends: boolean;
  /** The day the file was made */
  madeOn: Day;
  language: WorkerLanguage;
  opening: { days: number; on: Day } | null;
  advanceMonthly: number | null;
  advanceAgreed: boolean;
}

const termsOf = (r: { pay: string; basic: number; housing: number; other: number; insurance: string; rate: number | null }): PayTerms => ({
  pay: r.pay as PayKind, basic: r.basic, housing: r.housing, other: r.other, insurance: isInsurance(r.insurance) ? r.insurance : 'none', rate: r.rate,
});

/** The team without its owners, the longest with the shop first, as they are paid in a month; without one, as it was typed last. `ids`: only these. */
export async function loadPeople(tx: TenantDb, month: Month | null, ids?: readonly string[]): Promise<Person[]> {
  const rows = await tx.staff.findMany({
    where: { role: { not: 'owner' }, ...(ids && { id: { in: [...ids] } }) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true, nameAr: true, nameEn: true, role: true, branchId: true, mobile: true, active: true, dailyCapacity: true, pieceRate: true, teamFile: true, teamOldPays: { orderBy: { untilMonth: 'asc' } },
    },
  });
  return rows.map(({ teamFile: f, teamOldPays, pieceRate, ...s }) => {
    if (!f) return { ...s, file: null };
    const last = termsOf({ ...f, rate: pieceRate }), old = teamOldPays.map((o) => ({ ...termsOf(o), until: o.untilMonth }));
    return {
      ...s,
      file: {
        ...(month ? termsIn(last, old, month) : last), last, old, idNumber: f.idNumber, iban: f.iban, joinedOn: f.joinedOn && dayOf(f.joinedOn), leftOn: f.leftOn && dayOf(f.leftOn), attends: f.attends, madeOn: riyadhDay(f.createdAt),
        language: isWorkerLanguage(f.language) ? f.language : 'ar', opening: f.leaveHalves !== null && f.leaveOn ? { days: f.leaveHalves / 2, on: dayOf(f.leaveOn) } : null, advanceMonthly: f.advanceMonthly, advanceAgreed: f.advanceAgreed,
      },
    };
  });
}

/** How many of the team aren't counted: without a file, or working again while their file says that they left. */
export const unfiledOf = (people: readonly Person[], today: Day): number => people.filter((p) => p.active && (!p.file || (p.file.leftOn ?? today) < today)).length;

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

export interface ClosureRow extends Closed {
  id: string;
  /** Null: every branch */
  branchId: string | null;
}

/** The days the shop is closed that touch these, the soonest first. */
export async function loadClosures(tx: TenantDb, from: Day, to?: Day): Promise<ClosureRow[]> {
  const rows = await tx.teamClosure.findMany({ where: { toDay: { gte: dateOf(from) }, ...(to && { fromDay: { lte: dateOf(to) } }) }, orderBy: [{ fromDay: 'asc' }, { id: 'asc' }] });
  return rows.map((r) => ({ id: r.id, branchId: r.branchId, kind: r.kind as ClosureKind, fromDay: dayOf(r.fromDay), toDay: dayOf(r.toDay) }));
}

/** What a day asks at a branch: its hours then, and whether it was closed. Null: the shop hasn't said its hours. */
export interface PlannedDay {
  plan: DayPlan | null;
  periods: readonly Period[] | null;
  grace: number;
  closed: ClosureKind | null;
}

/** The hours each branch had before they were changed, in the order of their days. `from`: those that a day since then may be judged by. */
export async function loadOldHours(tx: TenantDb, from?: Day): Promise<Map<string, OldHours[]>> {
  const old = new Map<string, OldHours[]>();
  for (const r of await tx.teamOldHours.findMany({ where: from ? { untilDay: { gte: dateOf(from) } } : {}, orderBy: { untilDay: 'asc' } })) {
    old.set(r.branchId, [...(old.get(r.branchId) ?? []), { until: dayOf(r.untilDay), periods: r.hours as unknown as Period[], ramadan: r.ramadan as unknown as Period[] | null, offDays: r.offDays as Weekday[], grace: r.grace }]);
  }
  return old;
}

/** The plan of each day between two, by the hours the branch had then (decision 484), Ramadan's where it has others, and the days it was closed. */
export async function plansOf(tx: TenantDb, from: Day, to: Day): Promise<(branchId: string, day: Day) => PlannedDay> {
  const places = await loadPlaces(tx), ramadan = await ramadanDays(from, to), closures = await loadClosures(tx, from, to), old = await loadOldHours(tx, from);
  const made = new Map<string, PlannedDay>();
  return (branchId, day) => {
    const key = `${branchId} ${day}`, known = made.get(key);
    if (known) return known;
    const hours = hoursOn(places.get(branchId) ?? null, old.get(branchId) ?? [], day), plan = planOf(hours, day, ramadan(day));
    const closed = closures.find((c) => (c.branchId === null || c.branchId === branchId) && c.fromDay <= day && c.toDay >= day)?.kind ?? null;
    const of = { plan: plan && closed ? { ...plan, off: true } : plan, periods: hours && periodsOn(hours, ramadan(day)), grace: hours?.grace ?? GRACE_DEFAULT, closed };
    made.set(key, of);
    return of;
  };
}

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
  branchId: string;
  kind: MarkKind;
  at: Date;
  day: Day;
  via: 'phone' | 'pin' | 'tablet' | 'hand';
  distance: number | null;
  /** Taken out by the owner: it counts for nothing, and stays to be seen */
  undone: boolean;
}

/** What was recorded of these people between two days; `all`: with what was taken out. */
export async function loadMarks(tx: TenantDb, from: Day, to: Day, staffIds: readonly string[], all = false): Promise<MarkRow[]> {
  const rows = await tx.teamMark.findMany({
    where: { ...(all ? {} : { undoneAt: null }), day: { gte: dateOf(from), lte: dateOf(to) }, staffId: { in: [...staffIds] } }, orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: { id: true, staffId: true, branchId: true, kind: true, at: true, day: true, via: true, distance: true, undoneAt: true },
  });
  return rows.map(({ undoneAt, ...r }) => ({ ...r, kind: r.kind as MarkKind, via: r.via as MarkRow['via'], day: dayOf(r.day), undone: undoneAt !== null }));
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

/** The yearly leave left to somebody on a day. The day they leave it stops growing, and leave after it isn't taken: once they left, or with `leaving` on that day. */
export function leaveLeftOf(p: FiledPerson, leaves: readonly LeaveRow[], day: Day, leaving = false): number | null {
  const { joinedOn, leftOn, opening } = p.file, last = leaving ? day : leftOn && leftOn <= day ? leftOn : null;
  const taken = leaves.filter((l) => l.staffId === p.id && l.state === 'agreed' && l.kind === 'annual' && (!last || l.fromDay <= last)).map((l) => (last && l.toDay > last ? { ...l, toDay: last } : l));
  return leaveLeft({ joinedOn, opening, taken }, last ?? day);
}

export interface Attendance {
  records: DayRecord[];
  marks: MarkRow[];
  /** The branch each of these days is of, and what is judged by */
  branches: string[];
  /** The day they first checked in: before it no day of theirs is judged. Null: they haven't yet */
  since: Day | null;
}

/** The days of these people between two days, each judged by the hours of the branch they were at then. */
export async function attendanceOf(tx: TenantDb, people: readonly FiledPerson[], from: Day, to: Day, now: Date): Promise<Map<string, Attendance>> {
  const ids = people.map((p) => p.id), today = riyadhDay(now);
  const [marks, leaves, planned, since, before] = [await loadMarks(tx, from, to, ids), await loadLeaves(tx, { from, to, state: 'agreed' }), await plansOf(tx, from, to), await followedSince(tx), await branchesBefore(tx, from)];
  const days = daysWithin({ fromDay: from, toDay: to }, from, to);
  return new Map(people.map((p) => {
    const mine = marks.filter((m) => m.staffId === p.id), off = leaves.filter((l) => l.staffId === p.id), first = since.get(p.id) ?? null;
    // Somebody who moved to another branch: the days before are of the one they checked in at.
    let branchId = before.get(p.id) ?? mine[0]?.branchId ?? p.branchId;
    const branches = days.map((day) => (branchId = mine.find((m) => m.day === day)?.branchId ?? (day >= today ? p.branchId : branchId)));
    const records = days.map((day, i) => {
      const { plan, grace } = planned(branches[i] ?? p.branchId, day);
      return dayRecord({
        day, plan, grace, marks: mine.filter((m) => m.day === day), leave: off.some((l) => l.fromDay <= day && l.toDay >= day), followed: p.file.attends && worksOn(p, day) && first !== null && day >= first,
      }, today, now);
    });
    return [p.id, { records, marks: mine, branches, since: first }];
  }));
}

/**
 * The day each person first checked in, since the owner said that they do (decision 483): whoever hasn't been given
 * their link or their PIN yet isn't absent, whatever the others do.
 */
export async function followedSince(tx: TenantDb): Promise<Map<string, Day>> {
  const rows = await tx.$queryRaw<{ staffId: string; day: string }[]>`
    SELECT m.staff_id AS "staffId", min(m.day)::text AS day FROM team_marks m JOIN team_files f ON f.tenant_id = m.tenant_id AND f.staff_id = m.staff_id
    WHERE m.undone_at IS NULL AND m.day >= COALESCE(f.attends_from, m.day) GROUP BY m.staff_id`;
  return new Map(rows.map((r) => [r.staffId, r.day]));
}

/** The branch each person last checked in at before a day, within the two months before it. */
async function branchesBefore(tx: TenantDb, day: Day): Promise<Map<string, string>> {
  const rows = await tx.$queryRaw<{ staffId: string; branchId: string }[]>`
    SELECT DISTINCT ON (staff_id) staff_id AS "staffId", branch_id AS "branchId" FROM team_marks
    WHERE undone_at IS NULL AND day < ${day}::date AND day >= ${addDays(day, -60)}::date ORDER BY staff_id, at DESC, id DESC`;
  return new Map(rows.map((r) => [r.staffId, r.branchId]));
}

/** What is left of each person's advances. */
export async function advancesLeft(tx: TenantDb): Promise<Map<string, number>> {
  const sums = await tx.teamAdvance.groupBy({ by: ['staffId'], _sum: { amount: true } });
  return new Map(sums.map((s) => [s.staffId, s._sum.amount ?? 0]));
}

const STAGE_KINDS = ['stage_done', 'stage_redone', 'stage_back'] as const;

/** The stages of these pieces' timelines, in their order. */
export async function stagesOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, { quantity: number; events: StageEvent[] }>> {
  const items = new Map<string, { quantity: number; events: StageEvent[] }>();
  if (!itemIds.length) return items;
  const rows = await tx.orderEvent.findMany({
    where: { itemId: { in: [...itemIds] }, kind: { in: [...STAGE_KINDS] }, stage: { not: null } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { itemId: true, kind: true, stage: true, workerId: true, at: true, item: { select: { quantity: true } } },
  });
  for (const { itemId, item, kind, stage, ...e } of rows) {
    if (!itemId || !stage) continue;
    const of = items.get(itemId) ?? { quantity: item?.quantity ?? 0, events: [] };
    of.events.push({ ...e, stage, kind: kind as StageEvent['kind'] });
    items.set(itemId, of);
  }
  return items;
}

/**
 * The pieces each of these people is paid for between two moments, by the stages of the workshop's timeline: a stage
 * done again after rework isn't counted twice, and one that was moved back is of whoever finishes it then (decision
 * 452). It can be less than nothing, when one that was paid before turned out to be somebody else's.
 */
export async function piecesBetween(tx: TenantDb, spans: readonly { staffId: string; from: Date; to: Date }[]): Promise<Map<string, number>> {
  if (!spans.length) return new Map();
  const at = { gte: new Date(Math.min(...spans.map((s) => s.from.getTime()))), lt: new Date(Math.max(...spans.map((s) => s.to.getTime()))) };
  const workers = { in: spans.map((s) => s.staffId) };
  // Nearly every piece goes on without turning back: only the others' whole timeline is read.
  const back = await tx.orderEvent.findMany({ where: { OR: [{ kind: 'stage_back', workerId: null, at }, { kind: 'stage_redone', workerId: workers, at }], itemId: { not: null } }, select: { itemId: true } });
  const turned = await stagesOf(tx, [...new Set(back.flatMap((e) => e.itemId ?? []))]);
  const done = await tx.orderEvent.findMany({ where: { kind: 'stage_done', workerId: workers, at }, select: { itemId: true, workerId: true, at: true, item: { select: { quantity: true } } } });
  const count = new Map(spans.map((s) => [s.staffId, 0]));
  for (const s of spans) {
    const add = (n: number) => count.set(s.staffId, (count.get(s.staffId) ?? 0) + n);
    for (const e of done) if (e.workerId === s.staffId && e.at >= s.from && e.at < s.to && !turned.has(e.itemId ?? '')) add(e.item?.quantity ?? 0);
    for (const { quantity, events } of turned.values()) add(quantity * stagesOwed(events, s.staffId, s.from, s.to));
  }
  return count;
}
