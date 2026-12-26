import 'server-only';
import { riyadhDay, riyadhMoment } from '@/domain/calendar';
import { firstOf, monthOf, type Month } from '@/domain/modules/team/pay';
import { stageOfRole, WORK_STAGES, type WorkStage } from '@/domain/production';
import type { Role } from '@/domain/roles';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';

/*
 * The workshop's line (decision 458): how many pieces a day each stage can do, by what the owner said each worker
 * can; the stage that holds the others back; and what each worker did this month. What was sent back is for the
 * owner to see: it is taken off nobody's pay.
 */

export interface LineBoard {
  month: Month;
  /** The stages somebody works at, in the line's order; `capacity` null: nobody there has said what they can do */
  stages: { stage: WorkStage; people: number; capacity: number | null }[];
  /** The stage that can do the least */
  neck: WorkStage | null;
  workers: { id: string; nameAr: string; nameEn: string | null; role: Role; capacity: number | null; pieces: number; days: number; sentBack: number }[];
}

export async function lineBoard(viewer: Viewer, now: Date = new Date()): Promise<LineBoard> {
  assertRunsPeople(viewer);
  const month = monthOf(riyadhDay(now)), from = riyadhMoment(firstOf(month));
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const staff = (await tx.staff.findMany({ where: { active: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, nameAr: true, nameEn: true, role: true, dailyCapacity: true } })).filter((s) => stageOfRole(s.role));
    const events = await tx.orderEvent.findMany({ where: { kind: { in: ['stage_done', 'rework'] }, workerId: { in: staff.map((s) => s.id) }, at: { gte: from } }, select: { kind: true, workerId: true, at: true, item: { select: { quantity: true } } } });
    const stages = WORK_STAGES.map((stage) => {
      const here = staff.filter((s) => stageOfRole(s.role) === stage), can = here.flatMap((s) => (s.dailyCapacity ? [s.dailyCapacity] : []));
      return { stage, people: here.length, capacity: can.length ? can.reduce((sum, n) => sum + n, 0) : null };
    }).filter((s) => s.people);
    // Not every piece is embroidered: that stage holds the line back only for those that are.
    const known = stages.filter((s) => s.capacity !== null && s.stage !== 'emb'), least = Math.min(...known.map((s) => s.capacity ?? Infinity));
    return {
      month, stages, neck: known.length > 1 ? (known.find((s) => s.capacity === least)?.stage ?? null) : null,
      workers: staff.map((s) => {
        const mine = events.filter((e) => e.workerId === s.id), done = mine.filter((e) => e.kind === 'stage_done');
        const count = (list: typeof mine) => list.reduce((sum, e) => sum + (e.item?.quantity ?? 0), 0);
        return { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, role: s.role, capacity: s.dailyCapacity, pieces: count(done), days: new Set(done.map((e) => riyadhDay(e.at))).size, sentBack: count(mine.filter((e) => e.kind === 'rework')) };
      }),
    };
  });
}
