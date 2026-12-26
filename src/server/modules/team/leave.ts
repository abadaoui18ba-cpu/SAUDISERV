import 'server-only';
import { daysBetween, riyadhDay, type Day } from '@/domain/calendar';
import { isLeaveKind, leaveDays, overlaps, readLeave, type LeaveProblem } from '@/domain/modules/team/leave';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { dateOf, isFiled, leaveLeftOf, loadLeaves, loadPeople, lockPerson, worksOn, type LeaveRow } from './load';

/** Leave: asked for from a worker's page and answered here, or put in by the owner (decision 455), and changed when they come back before its end, or later. */

/** How long ago leave can have been, when it is put in late. */
const LATE_DAYS = 90;

export interface LeaveBoard {
  today: Day;
  people: { id: string; nameAr: string; nameEn: string | null; rest: number | null; yearly: boolean }[];
  /** Waiting first, then the latest; those over for more than half a year aren't here */
  leaves: (LeaveRow & { days: number; rest: number | null })[];
}

export async function leaveBoard(viewer: Viewer, now: Date = new Date()): Promise<LeaveBoard> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const people = (await loadPeople(tx, null)).filter(isFiled), leaves = await loadLeaves(tx);
    const left = new Map(people.map((p) => [p.id, leaveLeftOf(p, leaves, today)]));
    const shown = leaves.filter((l) => l.state !== 'cancelled' && (l.state === 'asked' || daysBetween(l.toDay, today) <= 180));
    return {
      today,
      people: people.filter((p) => worksOn(p, today)).map((p) => ({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, rest: left.get(p.id) ?? null, yearly: p.file.joinedOn !== null })),
      leaves: [...shown.filter((l) => l.state === 'asked'), ...shown.filter((l) => l.state !== 'asked')].map((l) => ({ ...l, days: leaveDays(l), rest: left.get(l.staffId) ?? null })),
    };
  });
}

export type LeaveRefusal = { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problem: LeaveProblem | 'overlap' | 'old' | 'kind' };
export type LeaveResult = { ok: true; id: string } | LeaveRefusal | SavedBefore<{ ok: true; id: string }>;

/** Writes leave for a person whose row is held: one stretch never lies over another. */
export async function addLeave(tx: TenantDb, staffId: string, input: { kind: string; from: string; to: string }, byWorker: boolean, now: Date): Promise<{ ok: true; id: string } | LeaveRefusal> {
  if (!isLeaveKind(input.kind)) return { ok: false, reason: 'invalid', problem: 'kind' };
  const read = readLeave(input.from, input.to);
  if ('problem' in read) return { ok: false, reason: 'invalid', problem: read.problem };
  if (daysBetween(read.fromDay, riyadhDay(now)) > (byWorker ? 7 : LATE_DAYS)) return { ok: false, reason: 'invalid', problem: 'old' };
  const others = await loadLeaves(tx, { staffId, from: read.fromDay, to: read.toDay });
  if (others.some((l) => (l.state === 'asked' || l.state === 'agreed') && overlaps(l, read))) return { ok: false, reason: 'invalid', problem: 'overlap' };
  const { id } = await tx.teamLeave.create({
    data: { staffId, kind: input.kind, fromDay: dateOf(read.fromDay), toDay: dateOf(read.toDay), byWorker, createdAt: now, ...(byWorker ? { state: 'asked' } : { state: 'agreed', decidedAt: now }) }, select: { id: true },
  });
  return { ok: true, id };
}

export async function recordLeave(viewer: Viewer, staffId: string, input: { kind: string; from: string; to: string }, send: Send | null = null, now: Date = new Date()): Promise<LeaveResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId)) return { ok: false, reason: 'notFound' };
  return saveOnce(viewer.tenantId, send, `team.leave:${staffId}`, async (tx): Promise<{ ok: true; id: string } | LeaveRefusal> => {
    await assertModule(tx, 'team', now);
    if (!(await lockPerson(tx, staffId))) return { ok: false, reason: 'notFound' };
    const added = await addLeave(tx, staffId, input, false, now);
    // What kind of leave it is, sick leave above all, is theirs: the log says the days alone.
    if (added.ok) await audit(tx, { actorId: viewer.staffId, action: 'team.leave_recorded', entity: 'staff', entityId: staffId, after: { leave: added.id, from: input.from, to: input.to } });
    return added;
  });
}

/** Answers a worker's request, or takes back leave that was agreed to. Pressed twice, it is answered once. */
export async function decideLeave(viewer: Viewer, id: string, answer: 'agreed' | 'refused' | 'cancelled', now: Date = new Date()): Promise<boolean> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamLeave.findUnique({ where: { id }, select: { staffId: true } });
    if (!found || !(await lockPerson(tx, found.staffId))) return false;
    const leave = await tx.teamLeave.findUniqueOrThrow({ where: { id }, select: { state: true } });
    if (leave.state === answer) return true;
    if (leave.state !== (answer === 'cancelled' ? 'agreed' : 'asked')) return false;
    await tx.teamLeave.update({ where: { id }, data: { state: answer, decidedAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: `team.leave_${answer}`, entity: 'staff', entityId: found.staffId, after: { leave: id } });
    return true;
  });
}

export interface LeavePage extends LeaveRow {
  nameAr: string;
  nameEn: string | null;
  days: number;
  today: Day;
}

/** Leave that was agreed to, on its own page. */
export async function leavePage(viewer: Viewer, id: string, now: Date = new Date()): Promise<LeavePage | null> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamLeave.findUnique({ where: { id }, select: { staffId: true, state: true, staff: { select: { nameAr: true, nameEn: true } } } });
    const leave = found?.state === 'agreed' ? (await loadLeaves(tx, { staffId: found.staffId })).find((l) => l.id === id) : undefined;
    return found && leave ? { ...leave, ...found.staff, days: leaveDays(leave), today: riyadhDay(now) } : null;
  });
}

export type ChangeLeaveResult = { ok: true } | LeaveRefusal;

/** They came back before the last day that was agreed to, or stayed away longer. */
export async function changeLeave(viewer: Viewer, id: string, to: string, now: Date = new Date()): Promise<ChangeLeaveResult> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<ChangeLeaveResult> => {
    await assertModule(tx, 'team', now);
    const found = await tx.teamLeave.findUnique({ where: { id }, select: { staffId: true } });
    if (!found || !(await lockPerson(tx, found.staffId))) return { ok: false, reason: 'notFound' };
    const leaves = await loadLeaves(tx, { staffId: found.staffId }), leave = leaves.find((l) => l.id === id);
    if (leave?.state !== 'agreed') return { ok: false, reason: 'notFound' };
    const read = readLeave(leave.fromDay, to);
    if ('problem' in read) return { ok: false, reason: 'invalid', problem: read.problem };
    if (leaves.some((l) => l.id !== id && (l.state === 'asked' || l.state === 'agreed') && overlaps(l, read))) return { ok: false, reason: 'invalid', problem: 'overlap' };
    if (read.toDay === leave.toDay) return { ok: true };
    await tx.teamLeave.update({ where: { id }, data: { toDay: dateOf(read.toDay) } });
    await audit(tx, { actorId: viewer.staffId, action: 'team.leave_changed', entity: 'staff', entityId: found.staffId, after: { leave: id, from: leave.fromDay, to: read.toDay } });
    return { ok: true };
  });
}
