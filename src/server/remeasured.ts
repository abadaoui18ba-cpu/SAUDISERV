import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { MEASURES, type Measurements, type Source } from '@/domain/measurements';
import { furthestBehind, type Stage } from '@/domain/order';
import { answeredMeasurements, newerMeasurements, parseItemSnapshot, type FrozenGarment, type LatestSet, type NewerMeasurements } from '@/domain/order-item';
import { can, canOpen } from '@/domain/roles';
import { isUuid } from './ids';
import { lockOrder } from './locks';
import { saveOnce, type SavedBefore, type Send } from './once';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * Measured again after the order was taken (decision 354). A piece is made from the measurements
 * frozen when its order was taken; when the person is measured again before it is ready, the shop is
 * asked whether the order uses the new ones. Until it answers, nothing changes by itself.
 */

/** Each person's latest measurements. */
export async function latestSets(tx: TenantDb, profileIds: string[]): Promise<Map<string, LatestSet>> {
  const ids = [...new Set(profileIds)];
  if (!ids.length) return new Map();
  const rows = await tx.$queryRaw<({ id: string; profileId: string; takenAt: Date; source: Source } & Measurements)[]>`
    SELECT DISTINCT ON (profile_id) id, profile_id AS "profileId", taken_at AS "takenAt", source::text AS source,
           length, shoulder, sleeve, chest, waist, hip, neck, cuff, hem
      FROM measurement_sets
     WHERE tenant_id = app_current_tenant() AND profile_id = ANY(${ids}::uuid[])
     ORDER BY profile_id, taken_at DESC, id DESC`;
  return new Map(
    rows.map((r) => [r.profileId, { id: r.id, takenAt: r.takenAt, source: r.source, mm: Object.fromEntries(MEASURES.map((m) => [m, r[m]])) as Measurements }]),
  );
}

/** What an order's pieces are asked about: the first of them made from other measurements than the person's latest. */
export function newerForOrder(items: readonly { stage: Stage; snapshot: unknown }[], latest: LatestSet | null): NewerMeasurements | null {
  const asked = items.flatMap((i) => newerMeasurements(parseItemSnapshot(i.snapshot)?.measurements ?? null, latest, i.stage) ?? []);
  const first = asked[0];
  return first ? { ...first, started: asked.some((n) => n.started) } : null;
}

/** An order still made from the measurements a person had before. */
export interface OpenWithEarlier extends NewerMeasurements {
  orderId: string;
  number: number;
  profileId: string;
  /** Where its piece furthest behind is */
  stage: Stage;
  items: { quantity: number; garment: Pick<FrozenGarment, 'nameAr' | 'nameEn'> }[];
}

/** A customer's open orders whose person was measured again since they were taken, for the customer's page. */
export async function openWithEarlier(viewer: Viewer, customerId: string): Promise<OpenWithEarlier[]> {
  if (!canOpen(viewer.role, 'customers') || !canOpen(viewer.role, 'orders')) throw new PermissionError('This role does not open customers and their orders');
  if (!isUuid(customerId)) return [];
  return withTenant(viewer.tenantId, async (tx) => {
    const orders = await tx.order.findMany({
      where: { customerId, cancelledAt: null, stage: { notIn: ['ready', 'done'] } },
      orderBy: [{ promisedOn: 'asc' }, { number: 'asc' }],
      select: {
        id: true,
        number: true,
        profileId: true,
        items: { orderBy: { position: 'asc' }, select: { stage: true, needsEmbroidery: true, quantity: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } } } },
      },
    });
    const latest = await latestSets(
      tx,
      orders.map((o) => o.profileId),
    );
    return orders.flatMap((o): OpenWithEarlier[] => {
      const newer = newerForOrder(o.items, latest.get(o.profileId) ?? null);
      if (!newer) return [];
      return [
        {
          ...newer,
          orderId: o.id,
          number: o.number,
          profileId: o.profileId,
          stage: furthestBehind(o.items).stage,
          items: o.items.map((i) => ({ quantity: i.quantity, garment: parseItemSnapshot(i.snapshot)?.garment ?? i.garmentType })),
        },
      ];
    });
  });
}

type Answered = { ok: true; number: number; customerId: string; profileId: string };

export type AnswerMeasurementsResult =
  | Answered
  /** closed: ready, delivered or cancelled; changed: answered meanwhile, or the person was measured once more */
  | { ok: false; reason: 'notFound' | 'closed' | 'changed' }
  | SavedBefore<Answered>;

/**
 * The shop's answer: the order is made from the measurements it was shown (setId), or stays as it
 * was taken. The piece keeps what it was before, for a workshop holding a sheet printed earlier. The
 * timeline says so with dates only: it outlives a customer whose data is deleted.
 */
export async function answerMeasurements(viewer: Viewer, orderId: string, setId: string, use: boolean, send: Send | null = null): Promise<AnswerMeasurementsResult> {
  if (!can(viewer.role, 'takeOrders') || !canOpen(viewer.role, 'orders')) throw new PermissionError('This role does not take orders');
  if (!isUuid(orderId) || !isUuid(setId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `measurements_for:${orderId}`, async (tx): Promise<AnswerMeasurementsResult> => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { number: true, stage: true, cancelledAt: true, customerId: true, profileId: true, items: { select: { id: true, stage: true, snapshot: true } } },
    });
    if (!order) return { ok: false, reason: 'notFound' };
    if (order.cancelledAt || order.stage === 'ready' || order.stage === 'done') return { ok: false, reason: 'closed' };
    const latest = (await latestSets(tx, [order.profileId])).get(order.profileId);
    if (!latest || latest.id !== setId) return { ok: false, reason: 'changed' };
    let answered = 0;
    for (const item of order.items) {
      const frozen = parseItemSnapshot(item.snapshot)?.measurements ?? null;
      if (!frozen || !newerMeasurements(frozen, latest, item.stage)) continue;
      const snapshot = { ...(item.snapshot as Prisma.JsonObject), measurements: answeredMeasurements(frozen, latest, use, now) };
      await tx.orderItem.update({ where: { id: item.id }, data: { snapshot: snapshot as unknown as Prisma.InputJsonValue } });
      answered++;
    }
    if (!answered) return { ok: false, reason: 'changed' };
    await tx.orderEvent.create({
      data: { orderId, at: now, kind: 'measurements_changed', staffId: viewer.staffId, data: { takenAt: latest.takenAt.toISOString(), use } },
    });
    return { ok: true, number: order.number, customerId: order.customerId, profileId: order.profileId };
  });
}
