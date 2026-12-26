/**
 * The shop's activity log as the owner reads it: the audit log (brief section 3, AuditLog),
 * grouped by what an entry is about. An entry's action names its group by its first word:
 * "payment.created" is money, "staff.role_changed" is the team.
 */

export const ACTIVITY_GROUPS = ['all', 'money', 'orders', 'designs', 'customers', 'prices', 'team', 'shop'] as const;
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];

/** The first word of the actions in each group. */
export const GROUP_SUBJECTS: Record<Exclude<ActivityGroup, 'all'>, readonly string[]> = {
  money: ['payment', 'invoice', 'cash', 'einv', 'buy', 'books'],
  orders: ['order'],
  designs: ['design'],
  customers: ['customer', 'profile', 'measurement'],
  prices: ['price'],
  team: ['staff', 'device', 'team'],
  shop: ['shop', 'branch', 'settings', 'message_template', 'marketing', 'reach', 'module', 'stock', 'retail'],
};

/** Entries on one page of the log; older ones are a link away. */
export const ACTIVITY_PAGE = 50;

export function isActivityGroup(value: unknown): value is ActivityGroup {
  return typeof value === 'string' && (ACTIVITY_GROUPS as readonly string[]).includes(value);
}

/** The group an action belongs to, or null for one no group lists (it shows under All only). */
export function groupOf(action: string): Exclude<ActivityGroup, 'all'> | null {
  const subject = action.split('.')[0] ?? '';
  for (const [group, subjects] of Object.entries(GROUP_SUBJECTS) as [Exclude<ActivityGroup, 'all'>, readonly string[]][]) {
    if (subjects.includes(subject)) return group;
  }
  return null;
}

/** The action beginnings a group's filter reads ("payment." and so on); none for All. */
export function groupPrefixes(group: ActivityGroup): string[] {
  return group === 'all' ? [] : GROUP_SUBJECTS[group].map((s) => `${s}.`);
}

/** One entry as the log screen reads it. `before` and `after` are what the action recorded. */
export interface ActivityEntry {
  id: string;
  at: Date;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
}

export interface ShopName {
  nameAr: string;
  nameEn: string | null;
}

/**
 * The names the entries of a page point at, by id, as they are now. The log keeps ids only, so
 * a customer deleted on request has no name here, and the screen says so.
 */
export interface ActivityNames {
  staff: Record<string, ShopName>;
  customers: Record<string, string>;
  profiles: Record<string, string>;
  branches: Record<string, ShopName>;
  /** Order numbers by order id */
  orders: Record<string, number>;
  /** Design numbers by design id, for the designs that still exist */
  designs: Record<string, number>;
  garments: Record<string, ShopName>;
  addOns: Record<string, ShopName>;
  offers: Record<string, ShopName>;
  /** What the modules keep a name of: suppliers and products */
  modules: Record<string, ShopName>;
}

export const NO_NAMES: ActivityNames = { staff: {}, customers: {}, profiles: {}, branches: {}, orders: {}, designs: {}, garments: {}, addOns: {}, offers: {}, modules: {} };
