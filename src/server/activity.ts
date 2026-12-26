import 'server-only';
import { ACTIVITY_PAGE, groupPrefixes, type ActivityEntry, type ActivityGroup, type ActivityNames } from '@/domain/activity';
import { isUuid } from './ids';
import { namesOf } from './modules/gate';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

export interface ActivityPage {
  entries: ActivityEntry[];
  names: ActivityNames;
  /** The id to read older entries from, when there are more */
  older: string | null;
  /** The page asked to start before an entry this shop doesn't have */
  lost: boolean;
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const idsOf = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => typeof v === 'string' && isUuid(v)))];

/**
 * One page of the shop's activity log, newest first: the owner's view of the audit log. A group
 * keeps the entries whose action starts with one of its words; `before` (an entry's id) reads
 * the entries older than that one. Names come from the shop's rows as they are now.
 */
export async function activityLog(viewer: Viewer, group: ActivityGroup, before: string | null): Promise<ActivityPage> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const prefixes = groupPrefixes(group);
    const inGroup = prefixes.length ? { OR: prefixes.map((p) => ({ action: { startsWith: p } })) } : {};
    let older = {};
    if (before !== null) {
      const from = isUuid(before) ? await tx.auditLog.findUnique({ where: { id: before }, select: { id: true, at: true } }) : null;
      if (!from) return { entries: [], names: await names(tx, []), older: null, lost: true };
      older = { OR: [{ at: { lt: from.at } }, { at: from.at, id: { lt: from.id } }] };
    }
    const rows = await tx.auditLog.findMany({
      where: { AND: [inGroup, older] },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: ACTIVITY_PAGE + 1,
      select: { id: true, at: true, actorId: true, action: true, entity: true, entityId: true, before: true, after: true },
    });
    const entries = rows.slice(0, ACTIVITY_PAGE);
    return {
      entries,
      names: await names(tx, entries),
      older: rows.length > ACTIVITY_PAGE ? (entries.at(-1)?.id ?? null) : null,
      lost: false,
    };
  });
}

/** The names the entries point at: one query per kind, one after another in the transaction. */
async function names(tx: TenantDb, entries: ActivityEntry[]): Promise<ActivityNames> {
  const of = (entity: string) => entries.filter((e) => e.entity === entity).map((e) => e.entityId);
  const fromAfter = (field: string) => entries.map((e) => record(e.after)[field]).filter((v): v is string => typeof v === 'string');

  const staffIds = idsOf([...entries.map((e) => e.actorId), ...of('staff')]);
  const customerIds = idsOf([...of('customer'), ...fromAfter('customerId')]);
  const profileIds = idsOf([...of('customer_profile'), ...fromAfter('profileId')]);
  const branchIds = idsOf([...of('branch'), ...entries.filter((e) => ['team_place', 'team_closure', 'retail_shelf', 'retail_item'].includes(e.entity)).flatMap((e) => [record(e.after).branchId, record(e.after).toBranchId] as string[])]);
  const orderIds = idsOf(of('order'));
  const designIds = idsOf(of('design'));
  const garmentIds = idsOf(of('garment_type'));
  const addOnIds = idsOf(of('add_on'));
  const offerIds = idsOf(of('message_template'));
  const moduleIds = idsOf([...of('buy_supplier'), ...fromAfter('supplierId'), ...of('retail_item')]);

  const nameSelect = { id: true, nameAr: true, nameEn: true } as const;
  const byId = <T extends { id: string }, V>(rows: T[], value: (row: T) => V) => Object.fromEntries(rows.map((r) => [r.id, value(r)]));
  const shopName = (r: { nameAr: string; nameEn: string | null }) => ({ nameAr: r.nameAr, nameEn: r.nameEn });

  const staff = staffIds.length ? await tx.staff.findMany({ where: { id: { in: staffIds } }, select: nameSelect }) : [];
  // A deleted customer's orders stay with a stand-in that has no name: it counts as deleted.
  const customers = customerIds.length ? await tx.customer.findMany({ where: { id: { in: customerIds }, deletedAt: null }, select: { id: true, name: true } }) : [];
  const profiles = profileIds.length
    ? await tx.customerProfile.findMany({ where: { id: { in: profileIds }, customer: { deletedAt: null } }, select: { id: true, name: true } })
    : [];
  const branches = branchIds.length ? await tx.branch.findMany({ where: { id: { in: branchIds } }, select: nameSelect }) : [];
  const orders = orderIds.length ? await tx.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true } }) : [];
  const designs = designIds.length ? await tx.design.findMany({ where: { id: { in: designIds } }, select: { id: true, number: true } }) : [];
  const garments = garmentIds.length ? await tx.garmentType.findMany({ where: { id: { in: garmentIds } }, select: nameSelect }) : [];
  const addOns = addOnIds.length ? await tx.addOn.findMany({ where: { id: { in: addOnIds } }, select: nameSelect }) : [];
  const offers = offerIds.length ? await tx.messageTemplate.findMany({ where: { id: { in: offerIds }, purpose: 'marketing' }, select: nameSelect }) : [];

  return {
    staff: byId(staff, shopName),
    customers: byId(customers, (c) => c.name),
    profiles: byId(profiles, (p) => p.name),
    branches: byId(branches, shopName),
    orders: byId(orders, (o) => o.number),
    designs: byId(designs, (d) => d.number),
    garments: byId(garments, shopName),
    addOns: byId(addOns, shopName),
    offers: byId(offers, shopName),
    modules: Object.fromEntries(await namesOf(tx, moduleIds)),
  };
}
