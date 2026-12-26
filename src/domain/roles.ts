/**
 * Roles, permissions and which sections each role may open.
 * Source: PERM and PERMS (prototype/core.js) and ROLEV (prototype/ai.js).
 * The server checks these on every page and action; the menus only mirror them.
 */

export const ROLES = ['owner', 'reception', 'cutter', 'tailor', 'embroiderer', 'finisher', 'qc', 'driver'] as const;
export type Role = (typeof ROLES)[number];

/** Workshop roles work on the workshop screen; each one runs one production stage. */
export const WORKSHOP_ROLES = ['cutter', 'tailor', 'embroiderer', 'finisher', 'qc'] as const satisfies readonly Role[];

/** In the order of PERM in the prototype. */
export const PERMISSIONS = [
  'takeOrders',
  'editPrices',
  'measure',
  'assignWork',
  'doStages',
  'inspect',
  'takePayment',
  'handOver',
  'stock',
  'reports',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** PERMS from the prototype: one flag per entry of PERMISSIONS. */
const PERMISSION_FLAGS: Record<Role, string> = {
  owner: '1111111111',
  reception: '1010001100',
  cutter: '0000100010',
  tailor: '0000100000',
  embroiderer: '0000100000',
  finisher: '0000100000',
  qc: '0001110000',
  driver: '0000001100',
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function can(role: Role, permission: Permission): boolean {
  return PERMISSION_FLAGS[role][PERMISSIONS.indexOf(permission)] === '1';
}

export function permissionsOf(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => can(role, p));
}

/** Sections of the back office in release 1, in menu order. */
export const SECTIONS = ['dashboard', 'orders', 'studio', 'customers', 'fittings', 'board', 'station', 'finance', 'settings'] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * ROLEV from the prototype: the owner sees everything, the front desk the daily work,
 * the workshop its screen and the production board. The driver (not in ROLEV) sees the
 * orders, to hand over ready ones and take the balance.
 */
const SECTIONS_BY_ROLE: Record<Role, readonly Section[]> = {
  owner: SECTIONS,
  reception: ['dashboard', 'orders', 'studio', 'customers', 'fittings'],
  cutter: ['station', 'board'],
  tailor: ['station', 'board'],
  embroiderer: ['station', 'board'],
  finisher: ['station', 'board'],
  qc: ['station', 'board'],
  driver: ['orders'],
};

export function sectionsFor(role: Role): Section[] {
  const allowed = SECTIONS_BY_ROLE[role];
  return SECTIONS.filter((s) => allowed.includes(s));
}

export function canOpen(role: Role, section: Section): boolean {
  return SECTIONS_BY_ROLE[role].includes(section);
}

/** The first screen a role sees after signing in. */
export function homeSection(role: Role): Section {
  const first = SECTIONS_BY_ROLE[role][0];
  if (!first) throw new Error(`Role ${role} has no section`);
  return first;
}

/**
 * The permissions the Team page shows: the stock's while the shop has that section, or purchasing, switched on. Reports
 * are outside release 1 (brief section 11), so they stay in the table above for later, out of the screens.
 */
export function shownPermissions(stock: boolean): Exclude<Permission, 'reports'>[] {
  return PERMISSIONS.filter((p) => p !== 'reports').filter((p) => p !== 'stock' || stock);
}

/** Setting up the shop (profile, branches, people and their roles) is the owner's job. */
export function canManageShop(role: Role): boolean {
  return role === 'owner';
}

/** Workshop roles have a daily capacity, which sets promised dates and the workshop load. */
export function hasDailyCapacity(role: Role): boolean {
  return (WORKSHOP_ROLES as readonly Role[]).includes(role);
}

/** One person of the team, as far as the owner rule is concerned. */
export interface TeamSeat {
  id: string;
  role: Role;
  active: boolean;
  /** Has signed in and can use the app. */
  joined: boolean;
}

/**
 * A shop always keeps an active owner who can sign in: otherwise nobody could change its
 * setup again. Checks the team as it would be after `change` (a new or edited person).
 */
export function keepsAnOwner(team: readonly TeamSeat[], change: TeamSeat): boolean {
  const after = team.some((s) => s.id === change.id) ? team.map((s) => (s.id === change.id ? change : s)) : [...team, change];
  return after.some((s) => s.role === 'owner' && s.active && s.joined);
}

/** Takes the orders out to customers: their list puts the deliveries first, and they can call a customer whose order is ready to go. */
export function delivers(role: Role): boolean {
  return role === 'driver';
}

/** Designs thobes and sends them for approval: the studio section and taking orders. */
export function canDesign(role: Role): boolean {
  return canOpen(role, 'studio') && can(role, 'takeOrders');
}

/**
 * Takes an order on the phone in four steps, standing with the customer (the prototype's phone
 * app): finds or adds the customer, measures them, designs with them and their signature, and
 * creates the order. Each step needs what its own screen needs.
 */
export function canTakeOnPhone(role: Role): boolean {
  return canDesign(role) && can(role, 'measure') && canOpen(role, 'customers') && canOpen(role, 'orders');
}
