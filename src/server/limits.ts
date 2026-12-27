import 'server-only';
import type { ModuleName } from '@/domain/modules';
import { limitsInForce, type PackCounts, type PackItem, type PackLimits } from '@/domain/packs';
import { shopSections } from './modules/gate';
import type { Viewer } from './viewer';
import { withTenant, type TenantDb } from './tenant';

/*
 * What a shop's plan lets it open (decisions 317 and 322). The branch, team and tablet services
 * ask here, in their own transaction, before they open one more; Khayt's payment and plan change
 * (src/server/admin/subscription.ts) take the same lock, so a plan isn't confirmed while
 * something is being added, and two additions can't both take the last place.
 */

/**
 * One change to what a shop has open, or to its plan, at a time. Taken before anything else is
 * locked in the transaction (after the team's lock, which the payment never takes).
 */
export async function lockPlan(tx: TenantDb, tenantId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`plan:${tenantId}`}))`;
}

/** How many of each a shop has open: showrooms and workshops open, people active, tablets set up and not expired. */
export async function shopCounts(tx: TenantDb, now: Date = new Date()): Promise<PackCounts> {
  const pointsOfSale = await tx.branch.count({ where: { active: true, kind: 'showroom' } });
  const workshops = await tx.branch.count({ where: { active: true, kind: 'workshop' } });
  const team = await tx.staff.count({ where: { active: true } });
  const tablets = await tx.workshopDevice.count({ where: { expiresAt: { gt: now } } });
  return { pointsOfSale, workshops, team, tablets };
}

/** The numbers kept on a shop's row: what it paid for. */
export function paidLimits(row: { packPointsOfSale: number | null; packWorkshops: number | null; packTeam: number | null; packTablets: number | null }): PackLimits {
  return { pointsOfSale: row.packPointsOfSale, workshops: row.packWorkshops, team: row.packTeam, tablets: row.packTablets };
}

const SHOP_PLAN = {
  isDemo: true,
  trialStartsAt: true,
  trialEndsAt: true,
  paidUntil: true,
  packId: true,
  packPointsOfSale: true,
  packWorkshops: true,
  packTeam: true,
  packTablets: true,
  packModules: true,
} as const;

/** The limits in force for the shop of this transaction (decision 317): null during its free days, for the demo shop, or without paid time. */
async function limitsNow(tx: TenantDb, tenantId: string, now: Date): Promise<PackLimits | null> {
  const shop = await tx.tenant.findUnique({ where: { id: tenantId }, select: SHOP_PLAN });
  return shop ? limitsInForce(shop, paidLimits(shop), now) : null;
}

/** Why one more was refused: the plan's number for it. */
export type PlanLimit = { reason: 'planLimit'; item: PackItem; limit: number };

/**
 * Whether the shop of this transaction may open one more of an item now; null when it may. Takes
 * the plan's lock, so the caller's addition and this count can't be raced.
 */
export async function overLimit(tx: TenantDb, tenantId: string, item: PackItem, now: Date = new Date()): Promise<PlanLimit | null> {
  await lockPlan(tx, tenantId);
  const limit = (await limitsNow(tx, tenantId, now))?.[item] ?? null;
  if (limit === null) return null;
  const counts = await shopCounts(tx, now);
  return counts[item] + 1 <= limit ? null : { reason: 'planLimit', item, limit };
}

/** What a shop's plan covers and how much of it is open, for Setup's pages and the subscription page. */
export interface PlanUse {
  packId: string | null;
  /** In force now: null during the free days, for the demo shop, and while locked */
  limits: PackLimits | null;
  /** What the shop paid for, in force or not (the subscription page compares the plans with it) */
  paid: PackLimits;
  counts: PackCounts;
  /** The sections it paid for, and those its owner has switched on, beside those of every plan (decision 420) */
  sections: { paid: ModuleName[]; using: ModuleName[] };
}

export async function planUse(viewer: Pick<Viewer, 'tenantId'>, now: Date = new Date()): Promise<PlanUse> {
  return withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: SHOP_PLAN });
    const paid = paidLimits(shop);
    return { packId: shop.packId, limits: limitsInForce(shop, paid, now), paid, counts: await shopCounts(tx, now), sections: await shopSections(tx, shop.packModules) };
  });
}
