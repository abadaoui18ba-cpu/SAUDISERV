import { can, sectionsFor, type Role, type Section } from '@/domain/roles';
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

export const NEW_ORDER_PATH = '/orders/new';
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

/** Menu groups (NAVG in prototype/ai.js), without what release 1 leaves out. */
export const NAV_GROUPS = [
  { key: 'daily', sections: ['dashboard', 'orders', 'studio', 'customers', 'fittings'] },
  { key: 'workshop', sections: ['board', 'station'] },
  { key: 'business', sections: ['finance'] },
  { key: 'system', sections: ['settings'] },
] as const satisfies readonly { key: string; sections: readonly Section[] }[];

export type NavGroupKey = (typeof NAV_GROUPS)[number]['key'];

/** The side menu for a role: only the groups and sections it may open. */
export function menuFor(role: Role): { key: NavGroupKey; sections: Section[] }[] {
  const allowed = new Set(sectionsFor(role));
  return NAV_GROUPS.map((g) => ({ key: g.key, sections: g.sections.filter((s) => allowed.has(s)) })).filter(
    (g) => g.sections.length > 0,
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
  if (can(role, 'takeOrders')) {
    // "New" sits in the middle, as in the prototype's phone app.
    tabs.splice(Math.min(2, tabs.length), 0, 'new');
  }
  tabs.push('more');
  return tabs;
}

export function tabPath(tab: TabKey): string {
  if (tab === 'new') return NEW_ORDER_PATH;
  if (tab === 'more') return MORE_PATH;
  return SECTION_PATH[tab];
}

export function tabIcon(tab: TabKey): IconName {
  if (tab === 'new') return 'plus';
  if (tab === 'more') return 'more';
  return SECTION_ICON[tab];
}
