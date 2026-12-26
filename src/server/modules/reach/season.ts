import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { addDays, daysBetween, isDay, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { checkLastDay, EXPECTED_MAX, fromLastYear, LAST_DAY_CHOICES, nextEid, SEASON_DAYS, seasonPlan, type SeasonPlan } from '@/domain/modules/reach/season';
import { audit } from '../../audit';
import type { Viewer } from '../../permissions';
import { loadWorkload } from '../../orders';
import { eidDays, ramadanOf, type EidDay } from '../../seasons';
import { loadSettings } from '../../settings';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { EidOrders } from '../registry';
import { assertRunsReach } from './access';

/** The workshop before the coming Eid, and the last day the shop takes an order for it (decision 473). */

const dateOf = (day: Day) => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/** The Eid the shop plans for now; null while the next one is far. */
async function coming(today: Day): Promise<EidDay | null> {
  const days = await eidDays(today, addDays(today, SEASON_DAYS)), next = nextEid(days, today);
  return days.find((d) => d.day === next?.day) ?? null;
}

/** The last day for orders due before the coming Eid, once the owner chose one. */
export async function eidOrders(tx: TenantDb, today: Day): Promise<EidOrders | null> {
  const eid = await coming(today);
  const row = eid ? await tx.reachSeason.findUnique({ where: { tenantId_year_eid: { tenantId: await tenantOf(tx), year: eid.year, eid: eid.eid } }, select: { lastDay: true } }) : null;
  return eid && row?.lastDay ? { eid: eid.day, lastDay: dayOf(row.lastDay) } : null;
}

const tenantOf = async (tx: TenantDb) => (await tx.tenant.findFirstOrThrow({ select: { id: true } })).id;

/** The pieces of the orders this names, without those cancelled or made again, and what is sold at the counter. */
async function pieces(tx: TenantDb, order: Prisma.OrderWhereInput): Promise<number> {
  return (await tx.orderItem.aggregate({ where: { order: { ...order, cancelledAt: null, reworkOfId: null, counter: false } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
}

export interface SeasonDate {
  key: 'founding' | 'ramadan' | 'lastDay' | 'fitr' | 'adha' | 'national';
  day: Day;
}

export interface SeasonView {
  today: Day;
  eid: EidDay | null;
  plan: SeasonPlan | null;
  /** The tailors' pieces a day, all together */
  perDay: number;
  /** Where the pieces to come are from: the owner, last year's orders, or nobody said */
  source: 'owner' | 'lastYear' | null;
  /** What the owner said was to come, and when */
  expected: { pieces: number; at: Date } | null;
  lastDay: Day | null;
  /** The days the page offers for it */
  choices: { before: number; day: Day }[];
  /** The year's days that move thobes, the soonest first */
  dates: SeasonDate[];
}

/** The year's fixed days: the Founding Day and the National Day. */
const FIXED = [
  { key: 'founding', on: '02-22' },
  { key: 'national', on: '09-23' },
] as const;

export async function seasonView(viewer: Viewer, now: Date = new Date()): Promise<SeasonView> {
  assertRunsReach(viewer);
  const today = riyadhDay(now), eid = await coming(today), year = Number(today.slice(0, 4));
  const ahead = await eidDays(addDays(today, 1), addDays(today, 365)), ramadans = await Promise.all(ahead.filter((e) => e.eid === 'fitr').map((e) => ramadanOf(e.year)));
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const { tailorPiecesPerDay: perDay } = await loadWorkload(tx), week = (await loadSettings(tx)).orders.workDays;
    const row = eid ? await tx.reachSeason.findUnique({ where: { tenantId_year_eid: { tenantId: viewer.tenantId, year: eid.year, eid: eid.eid } } }) : null;
    const lastDay = row?.lastDay ? dayOf(row.lastDay) : null, expected = row?.expectedAt ? { pieces: row.expected ?? 0, at: row.expectedAt } : null;
    const dates: SeasonDate[] = [
      ...ahead.map((e): SeasonDate => ({ key: e.eid, day: e.day })),
      ...ramadans.flatMap((day): SeasonDate[] => (day && day > today ? [{ key: 'ramadan', day }] : [])),
      ...FIXED.map(({ key, on }): SeasonDate => ({ key, day: `${year}-${on}` > today ? `${year}-${on}` : `${year + 1}-${on}` })),
      ...(lastDay && lastDay >= today ? [{ key: 'lastDay' as const, day: lastDay }] : []),
    ].sort((a, b) => (a.day < b.day ? -1 : 1));
    if (!eid) return { today, eid, plan: null, perDay, source: null, expected: null, lastDay: null, choices: [], dates };
    const queue = await tx.orderItem.aggregate({ where: { stage: { in: ['new', 'cut', 'sew'] }, order: { cancelledAt: null, promisedOn: { lt: dateOf(eid.day) } } }, _sum: { quantity: true } });
    let toCome: number | null;
    if (expected) toCome = Math.max(0, expected.pieces - (await pieces(tx, { createdAt: { gt: expected.at }, promisedOn: { lt: dateOf(eid.day) } })));
    else {
      // Last year, from the same distance to that Eid until it.
      const before = (await eidDays(addDays(eid.day, -400), addDays(eid.day, -300))).find((e) => e.eid === eid.eid);
      toCome = before ? fromLastYear(await pieces(tx, { createdAt: { gte: riyadhMoment(addDays(before.day, -daysBetween(today, eid.day))), lt: riyadhMoment(before.day) } })) : null;
    }
    return {
      today,
      eid,
      plan: seasonPlan({ today, eid: eid.day, week, perDay, booked: queue._sum.quantity ?? 0, toCome }),
      perDay,
      source: expected ? 'owner' : toCome === null ? null : 'lastYear',
      expected,
      lastDay,
      choices: LAST_DAY_CHOICES.map((before) => ({ before, day: addDays(eid.day, -before) })).filter((c) => c.day >= today),
      dates,
    };
  });
}

export interface SeasonInput {
  /** A day, or empty for none */
  lastDay: string;
  /** The pieces still to come, or null when the owner doesn't say */
  expected: number | null;
}
export type SaveSeasonResult = { ok: true } | { ok: false; reason: 'far' } | { ok: false; reason: 'invalid'; problems: Partial<Record<'lastDay' | 'expected', 'invalid' | 'past' | 'afterEid'>> };

/** The owner's plan for the coming Eid. What they expect counts from the moment they say it. */
export async function saveSeason(viewer: Viewer, input: SeasonInput, now: Date = new Date()): Promise<SaveSeasonResult> {
  assertRunsReach(viewer);
  const today = riyadhDay(now), eid = await coming(today);
  if (!eid) return { ok: false, reason: 'far' };
  const problems: Partial<Record<'lastDay' | 'expected', 'invalid' | 'past' | 'afterEid'>> = {}, { expected } = input;
  return withTenant(viewer.tenantId, async (tx): Promise<SaveSeasonResult> => {
    await assertModule(tx, 'reach', now);
    const key = { tenantId_year_eid: { tenantId: viewer.tenantId, year: eid.year, eid: eid.eid } }, row = await tx.reachSeason.findUnique({ where: key });
    // A last day that has passed stays as it is when only the pieces change.
    if (input.lastDay && !(row?.lastDay && dayOf(row.lastDay) === input.lastDay)) {
      const check = isDay(input.lastDay) ? checkLastDay(input.lastDay, today, eid.day) : 'invalid';
      if (check !== 'ok') problems.lastDay = check;
    }
    if (expected !== null && !(Number.isInteger(expected) && expected >= 0 && expected <= EXPECTED_MAX)) problems.expected = 'invalid';
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const same = row !== null && row.expected === expected;
    const data = { lastDay: input.lastDay ? dateOf(input.lastDay) : null, expected, expectedAt: expected === null ? null : same ? row.expectedAt : now };
    const { id } = await tx.reachSeason.upsert({ where: key, create: { year: eid.year, eid: eid.eid, ...data }, update: data, select: { id: true } });
    await audit(tx, { actorId: viewer.staffId, action: 'reach.season_saved', entity: 'reach_season', entityId: id, after: { eid: eid.eid, lastDay: input.lastDay || null, expected } });
    return { ok: true };
  });
}
