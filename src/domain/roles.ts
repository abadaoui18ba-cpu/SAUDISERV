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
