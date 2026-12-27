import 'server-only';
import { addDays, type Day, daysBetween, isDay, riyadhDay, WEEK, type Weekday } from '@/domain/calendar';
import { RADIUS_MAX, RADIUS_MIN, readSpot } from '@/domain/modules/team/attendance';
import { GRACE_MAX, hoursOn, readPeriods, sameHours, type Period, type PeriodsProblem } from '@/domain/modules/team/hours';
import { toLatinDigits } from '@/domain/phone';
import { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsPeople } from './access';
import { HAND_MAX_DAYS } from './attendance';
import { dateOf, loadOldHours, loadPlaces, type Place } from './load';

/*
 * A branch's working hours and the zone around it (decisions 448 and 449). The owner sets the zone standing in the
 * shop, with their own phone, or pastes the shop's place from Google Maps.
 */

export interface PlaceRow {
  branchId: string;
  nameAr: string;
  nameEn: string | null;
  /** People of the team who work there and have a file */
  people: number;
  place: Place | null;
  /** The day these hours started, when it had others before; null: it always had them */
  since: Day | null;
}

/** Every open branch, and one that is closed while somebody works there. */
export async function listPlaces(viewer: Viewer): Promise<PlaceRow[]> {
  assertRunsPeople(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team');
    const places = await loadPlaces(tx), old = await loadOldHours(tx);
    const branches = await tx.branch.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true, active: true, _count: { select: { staff: { where: { active: true, role: { not: 'owner' }, teamFile: { isNot: null } } } } } },
    });
    return branches.filter((b) => b.active || b._count.staff).map((b) => {
      const last = old.get(b.id)?.at(-1);
      return { branchId: b.id, nameAr: b.nameAr, nameEn: b.nameEn, people: b._count.staff, place: places.get(b.id) ?? null, since: last ? addDays(last.until, 1) : null };
    });
  });
}

export interface PlaceInput {
  /** "24.7136, 46.6753", or the address of a Google Maps page; empty: nobody's phone checks in there */
  spot: string;
  radius: string;
  periods: readonly Period[];
  /** Null: Ramadan is as other days */
  ramadan: readonly Period[] | null;
  offDays: readonly number[];
  grace: string;
  /** The day the hours typed here start, once the branch has some: the days before keep theirs. Empty: today */
  from: string;
}

export type PlaceField = 'spot' | 'radius' | 'periods' | 'ramadan' | 'grace' | 'from';
export type PlaceResult = { ok: true } | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Partial<Record<PlaceField, 'invalid' | PeriodsProblem>> };

const whole = (typed: string, min: number, max: number): number | null => {
  const text = toLatinDigits(typed).trim();
  return /^\d{1,4}$/.test(text) && Number(text) >= min && Number(text) <= max ? Number(text) : null;
};

export async function savePlace(viewer: Viewer, branchId: string, input: PlaceInput, now: Date = new Date()): Promise<PlaceResult> {
  assertRunsPeople(viewer);
  if (!isUuid(branchId)) return { ok: false, reason: 'notFound' };
  const problems: Partial<Record<PlaceField, 'invalid' | PeriodsProblem>> = {};
  const spot = input.spot.trim() ? readSpot(toLatinDigits(input.spot)) : null;
  if (input.spot.trim() && !spot) problems.spot = 'invalid';
  const radius = whole(input.radius, RADIUS_MIN, RADIUS_MAX), grace = whole(input.grace, 0, GRACE_MAX);
  if (radius === null) problems.radius = 'invalid';
  if (grace === null) problems.grace = 'invalid';
  const periods = readPeriods(input.periods), ramadan = input.ramadan && readPeriods(input.ramadan);
  if ('problem' in periods) problems.periods = periods.problem;
  if (ramadan && 'problem' in ramadan) problems.ramadan = ramadan.problem;
  const today = riyadhDay(now), start = input.from.trim() || today;
  if (!isDay(start) || start > today || daysBetween(start, today) > HAND_MAX_DAYS) problems.from = 'invalid';
  if (radius === null || grace === null || 'problem' in periods || (ramadan && 'problem' in ramadan) || problems.spot || problems.from) return { ok: false, reason: 'invalid', problems };
  const offDays = WEEK.filter((d: Weekday) => input.offDays.includes(d));
  return withTenant(viewer.tenantId, async (tx): Promise<PlaceResult> => {
    await assertModule(tx, 'team', now);
    if (!(await tx.branch.findUnique({ where: { id: branchId }, select: { id: true } }))) return { ok: false, reason: 'notFound' };
    await tx.$queryRaw`SELECT id FROM team_places WHERE branch_id = ${branchId}::uuid FOR UPDATE`;
    const place = (await loadPlaces(tx)).get(branchId);
    if (place) {
      // The days before keep the hours they were worked by (decision 484).
      const until = addDays(start, -1), was = hoursOn(place, (await loadOldHours(tx, until)).get(branchId) ?? [], until);
      await tx.teamOldHours.deleteMany({ where: { branchId, untilDay: { gte: dateOf(until) } } });
      if (was && !sameHours(was, { periods: periods.periods, ramadan: ramadan && ramadan.periods, offDays, grace })) {
        await tx.teamOldHours.create({
          data: {
            branchId, untilDay: dateOf(until), grace: was.grace, offDays: [...was.offDays], hours: was.periods as unknown as Prisma.InputJsonValue, ramadan: was.ramadan ? (was.ramadan as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
          },
        });
      }
    }
    const data = {
      lat: spot?.lat ?? null, lng: spot?.lng ?? null, radius, grace, offDays: [...offDays], hours: periods.periods as unknown as Prisma.InputJsonValue,
      ramadan: ramadan ? (ramadan.periods as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    };
    const before = await tx.teamPlace.findFirst({ where: { branchId }, select: { id: true } });
    const { id } = before ? await tx.teamPlace.update({ where: { id: before.id }, data, select: { id: true } }) : await tx.teamPlace.create({ data: { branchId, ...data }, select: { id: true } });
    await audit(tx, { actorId: viewer.staffId, action: 'team.place_saved', entity: 'team_place', entityId: id, after: { branchId, zone: spot ? radius : null } });
    return { ok: true };
  });
}
