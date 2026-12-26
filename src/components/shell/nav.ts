import type { ModuleName } from '@/domain/modules';
import { canTakeOnPhone, homeSection, sectionsFor, type Role, type Section } from '@/domain/roles';
import type { IconName } from '@/components/ui/Icon';

/** Where each section lives. */
export const SECTION_PATH: Record<Section, string> = {
  dashboard: '/dashboard',
  orders: '/orders',
  studio: '/studio',
  customers: '/customers',
  fittings: '/fittings',
  board: '/board',
  station: '/station',
  finance: '/finance',
  settings: '/settings',
};

/**
 * Where a role starts, after signing in and from the logo: its first section; the driver on the
 * orders that are ready, which are the ones to take out.
 */
export function homePath(role: Role): string {
  return role === 'driver' ? '/orders?f=ready' : SECTION_PATH[homeSection(role)];
}

/** The phone's four steps to an order (the prototype's phone app); the counter's form is /orders/new. */
export const TAKE_PATH = '/take';
export const MORE_PATH = '/more';

export const SECTION_ICON: Record<Section, IconName> = {
  dashboard: 'dash',
  orders: 'orders',
  studio: 'studio',
  customers: 'cust',
  fittings: 'fit',
  board: 'board',
  station: 'station',
  finance: 'fin',
  settings: 'setup',
};

export const MODULE_ICON: Record<ModuleName, IconName> = { einv: 'einv', retail: 'store', stock: 'stock', buy: 'buy', books: 'books', team: 'team', reach: 'reach' };

/** Menu groups (NAVG in prototype/ai.js), without what release 1 leaves out. */
export const NAV_GROUPS = [
  { key: 'daily', sections: ['dashboard', 'orders', 'studio', 'customers', 'fittings'] },
  { key: 'workshop', sections: ['board', 'station'] },
  { key: 'business', sections: ['finance'] },
  { key: 'system', sections: ['settings'] },
] as const satisfies readonly { key: string; sections: readonly Section[] }[];

export type NavGroupKey = (typeof NAV_GROUPS)[number]['key'];

/**
 * The side menu for a role: only the groups and sections it may open. `modules` are Khayt's sections that
 * work in the shop and that this person opens: they go with the business.
 */
export function menuFor(role: Role, modules: readonly ModuleName[] = []): { key: NavGroupKey; sections: Section[]; modules: ModuleName[] }[] {
  const allowed = new Set(sectionsFor(role));
  return NAV_GROUPS.map((g) => ({ key: g.key, sections: g.sections.filter((s) => allowed.has(s)), modules: g.key === 'business' ? [...modules] : [] })).filter(
    (g) => g.sections.length + g.modules.length > 0,
  );
}

/** Sections that can be a bottom tab, in order of preference. */
const TAB_SECTIONS = ['dashboard', 'orders', 'customers', 'station', 'board'] as const satisfies readonly Section[];
export type TabKey = (typeof TAB_SECTIONS)[number] | 'new' | 'more';

/**
 * Bottom tabs on phones (the prototype's phone app: Home, Orders, New, Customers),
 * plus More for the rest of the menu.
 */
export function tabsFor(role: Role): TabKey[] {
  const allowed = sectionsFor(role);
  const main = TAB_SECTIONS.filter((s) => allowed.includes(s)).slice(0, 3);
  const tabs: TabKey[] = [...main];
  if (canTakeOnPhone(role)) {
    // "New" sits in the middle, as in the prototype's phone app, and opens its four steps.
    tabs.splice(Math.min(2, tabs.length), 0, 'new');
  }
  tabs.push('more');
  return tabs;
}

export function tabPath(tab: TabKey): string {
  if (tab === 'new') return TAKE_PATH;
  if (tab === 'more') return MORE_PATH;
  return SECTION_PATH[tab];
}

export function tabIcon(tab: TabKey): IconName {
  if (tab === 'new') return 'plus';
  if (tab === 'more') return 'more';
  return SECTION_ICON[tab];
}
