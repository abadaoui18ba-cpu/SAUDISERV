/**
 * Khayt's business sections as modules (docs/modules-architecture.md, decisions 385 to 392). The
 * base (customers, orders, the workshop, payments, invoices, the customer's page and messages)
 * is always there and needs none of them, and none of them needs another. Pure rules:
 * src/server/modules applies them. A module's own rules live in a folder beside this file,
 * src/domain/modules/<its name>.
 */
import type { Role } from '../roles';
import { shopAccess, type ShopPlan } from '../subscription';

/** E-invoicing with ZATCA, what is sold beside the thobes, stock, purchasing, accounts, people and pay, customers and marketing. */
export const MODULES = ['einv', 'retail', 'stock', 'buy', 'books', 'team', 'reach'] as const;
export type ModuleName = (typeof MODULES)[number];

export function isModule(value: unknown): value is ModuleName {
  return typeof value === 'string' && (MODULES as readonly string[]).includes(value);
}

/** The modules in a kept list, in Khayt's order: a name this version doesn't know is left out. */
export function modulesIn(names: readonly string[]): ModuleName[] {
  return MODULES.filter((m) => names.includes(m));
}

/** In every plan, whatever it lists: the law asks for e-invoicing, so no shop loses it by its plan (decision 393). */
export const EVERY_PLAN: readonly ModuleName[] = ['einv'];

/**
 * The modules a shop's plan gives it: every one during its free days and in Khayt's demo shop, those
 * it paid for (and those of every plan) while its paid time runs, none once it is locked.
 */
export function planModules(shop: ShopPlan, paid: readonly string[], now: Date): ModuleName[] {
  const { state } = shopAccess(shop, now);
  if (state === 'demo' || state === 'trial') return [...MODULES];
  return state === 'paid' ? modulesIn([...EVERY_PLAN, ...paid]) : [];
}

/** A stretch of time the shop had a module switched on; `offAt` is null while it still is. */
export interface OnPeriod {
  onAt: Date;
  offAt: Date | null;
}

export interface ModuleState {
  /** It exists in this version of Khayt; otherwise nothing of it is shown */
  built: boolean;
  /** The plan gives it */
  inPlan: boolean;
  /** The shop switched it on */
  on: boolean;
  /** It works: all three */
  running: boolean;
}

export function moduleState(built: boolean, inPlan: boolean, on: boolean): ModuleState {
  return { built, inPlan, on, running: built && inPlan && on };
}

/**
 * Where a module's own pages start, and who opens them: for the menu and the links to them. Its services
 * have their own rules, and check them whatever a page shows (tests/db/stock.db.test.ts compares).
 */
export const MODULE_HOME: Partial<Record<ModuleName, { href: string; roles: readonly Role[] }>> = {
  einv: { href: '/e-invoicing', roles: ['owner'] },
  retail: { href: '/products', roles: ['owner', 'reception'] },
  stock: { href: '/stock', roles: ['owner', 'reception', 'cutter'] },
  buy: { href: '/purchasing', roles: ['owner', 'cutter'] },
  books: { href: '/accounts', roles: ['owner'] },
  team: { href: '/people', roles: ['owner'] },
  reach: { href: '/marketing', roles: ['owner', 'reception'] },
};

export function opensModule(role: Role, module: ModuleName): boolean {
  return MODULE_HOME[module]?.roles.includes(role) ?? false;
}

/* ------------------------------------------------------------------ Events */

/**
 * What the base, or a module, says happened, and which row says the rest: events carry ids only.
 * - order.taken, order.cancelled, order.handed_over: the order
 * - piece.stage_done: the entry of the order's timeline (its piece, stage and worker); a stage done
 *   again after rework isn't said twice
 * - payment.recorded: the payment (a refund or a correction is one too, with its negative amount)
 * - invoice.issued: the tax invoice or the credit note
 * - stock.adjusted: the stock's movement by which a count set a roll right, or a roll was written off; not
 *   one that goes back with its purchase order, whose credit note says what it was worth
 * - bill.recorded: a supplier's invoice, its credit note, or what the shop owed it before Khayt: recorded,
 *   changed or taken out; the row says how it is now
 * - supplier.paid: what a supplier was paid, or gave back (one taken back is an opposite payment)
 * - wages.recorded: a month's pay that was agreed to, or taken back; the row says which
 * - wages.paid: a person's payslip that was paid, or wasn't after all; the row says how it is now
 * - advance.recorded: an advance given or paid back (one taken back is an opposite row); an instalment is its month's pay's
 */
export const EVENT_KINDS = ['order.taken', 'order.cancelled', 'order.handed_over', 'piece.stage_done', 'payment.recorded', 'invoice.issued', 'stock.adjusted', 'bill.recorded', 'supplier.paid', 'wages.recorded', 'wages.paid', 'advance.recorded'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export function isEventKind(value: unknown): value is EventKind {
  return typeof value === 'string' && (EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * The events each module takes, and whether those from before it was switched on are kept for it.
 * The accounts must have every riyal and the invoices must all be sent, so theirs wait. The stock
 * asks for a count instead, and pay reads the workshop's own timeline when it is worked out (decision 452). An order's cloth is chosen as it is
 * taken, through the stock's port, and what is held follows from the orders themselves (decision 409):
 * the stock takes only the cuts.
 */
export const TAKES: Record<ModuleName, { kinds: readonly EventKind[]; waits: boolean }> = {
  einv: { kinds: ['invoice.issued'], waits: true },
  retail: { kinds: [], waits: false },
  stock: { kinds: ['piece.stage_done'], waits: false },
  buy: { kinds: [], waits: false },
  books: { kinds: ['payment.recorded', 'stock.adjusted', 'bill.recorded', 'supplier.paid', 'wages.recorded', 'wages.paid', 'advance.recorded'], waits: true },
  team: { kinds: [], waits: false },
  reach: { kinds: [], waits: false },
};

export function takersOf(kind: EventKind): ModuleName[] {
  return MODULES.filter((m) => TAKES[m].kinds.includes(kind));
}

/** Whether an event is the module's to take: it takes its kind, and it had been switched on then, or its events wait. */
export function isFor(module: ModuleName, event: { kind: EventKind; at: Date }, periods: readonly OnPeriod[]): boolean {
  const { kinds, waits } = TAKES[module];
  if (!kinds.includes(event.kind)) return false;
  const t = event.at.getTime();
  return waits || periods.some((p) => t >= p.onAt.getTime() && (p.offAt === null || t < p.offAt.getTime()));
}
