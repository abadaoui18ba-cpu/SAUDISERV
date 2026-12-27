import 'server-only';
import { addDays, type Day, daysBetween, riyadhDay } from '@/domain/calendar';
import { type Closed, type ClosedProblem, holidays, isClosure, readClosed } from '@/domain/modules/team/closures';
import { overlaps } from '@/domain/modules/team/leave';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { eidDays } from '../../seasons';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { type ClosureRow, dateOf, dayOf, loadClosures } from './load';

/** The days the shop is closed (decision 485): said by the owner, for a branch or for all of them. */

/** How long ago they can have been, and how far ahead they can be said. */
const LATE_DAYS = 90, AHEAD_DAYS = 370;

export interface ClosedBoard {
  today: Day;
  branches: { id: string; nameAr: string; nameEn: string | null }[];
  /** Those of the last two months and the ones to come */
  closed: ClosureRow[];
  /** The next holidays, as they are usually kept, that nobody said yet */
  next: Closed[];
}

export async function closedBoard(viewer: Viewer, now: Date = new Date()): Promise<ClosedBoard> {
  assertRunsPeople(viewer);
  const today = riyadhDay(now), from = addDays(today, -14), to = addDays(today, 240), eids = await eidDays(from, to);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const closed = await loadClosures(tx, addDays(today, -60));
    return {
      today, closed, branches: await tx.branch.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } }),
      next: holidays(from, to, eids).filter((h) => !closed.some((c) => overlaps(c, h))).slice(0, 3),
    };
  });
}

export interface ClosedInput {
  kind: string;
  from: string;
  to: string;
  /** Empty: every branch */
  branchId: string;
}

export type ClosedRefusal = { ok: false; reason: 'invalid'; field: 'kind' | 'from' | 'to' | 'branch'; problem: ClosedProblem | 'old' | 'far' | 'overlap' };
export type ClosedResult = { ok: true } | ClosedRefusal | SavedBefore<{ ok: true }>;

export async function addClosed(viewer: Viewer, input: ClosedInput, send: Send | null = null, now: Date = new Date()): Promise<ClosedResult> {
  assertRunsPeople(viewer);
  const { kind } = input, branchId = input.branchId || null, today = riyadhDay(now), read = readClosed(input.from, input.to);
  if (!isClosure(kind)) return { ok: false, reason: 'invalid', field: 'kind', problem: 'invalid' };
  if ('problem' in read) return { ok: false, reason: 'invalid', ...read };
  if (daysBetween(read.fromDay, today) > LATE_DAYS) return { ok: false, reason: 'invalid', field: 'from', problem: 'old' };
  if (daysBetween(today, read.toDay) > AHEAD_DAYS) return { ok: false, reason: 'invalid', field: 'to', problem: 'far' };
  return saveOnce(viewer.tenantId, send, 'team.closed', async (tx): Promise<{ ok: true } | ClosedRefusal> => {
    await assertModule(tx, 'team', now);
    if (branchId && !(isUuid(branchId) && (await tx.branch.count({ where: { id: branchId } })))) return { ok: false, reason: 'invalid', field: 'branch', problem: 'invalid' };
    const others = await loadClosures(tx, read.fromDay, read.toDay);
    if (others.some((c) => c.branchId === null || c.branchId === branchId)) return { ok: false, reason: 'invalid', field: 'from', problem: 'overlap' };
    const { id } = await tx.teamClosure.create({ data: { branchId, kind, fromDay: dateOf(read.fromDay), toDay: dateOf(read.toDay) }, select: { id: true } });
    await audit(tx, { actorId: viewer.staffId, action: 'team.closed_said', entity: 'team_closure', entityId: id, after: { kind, from: read.fromDay, to: read.toDay, branchId } });
    return { ok: true };
  });
}

/** The shop was open on those days after all. */
export async function removeClosed(viewer: Viewer, id: string, now: Date = new Date()): Promise<boolean> {
  assertRunsPeople(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const row = await tx.teamClosure.findUnique({ where: { id } });
    if (!row || !(await tx.teamClosure.deleteMany({ where: { id } })).count) return false;
    await audit(tx, { actorId: viewer.staffId, action: 'team.closed_undone', entity: 'team_closure', entityId: id, after: { kind: row.kind, from: dayOf(row.fromDay), to: dayOf(row.toDay), branchId: row.branchId } });
    return true;
  });
}
