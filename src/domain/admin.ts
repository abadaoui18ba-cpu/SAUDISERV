/**
 * Khayt's admin console (decisions 278 to 291): which shops and accounts each list shows, how a
 * shop's use is read, what an admin may do to a shop or an account, and what they may type. Pure
 * rules: src/server/admin reads and writes, and checks each action against them.
 */
import { normalizeSaudiMobile, toLatinDigits } from './phone';
import { searchKey } from './search';
import { shopAccess, type ShopPlan } from './subscription';

/** Rows on one page of a list. */
export const ADMIN_PAGE_SIZE = 50;
/** A note on a shop, and the reason a shop is paused (decisions 281 and 284). */
export const NOTE_MAX = 2000;
export const REASON_MAX = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A shop is new for its first 30 days, active when used in the last 7, quiet after 14 without use (decision 280). */
export const SHOP_DAYS = { new: 30, active: 7, quiet: 14 } as const;
/** A new shop still without an order this many days after it was made is one to help (the overview). */
export const HELP_AFTER_DAYS = 3;

/** Everything Khayt's team can do in the console, as its activity record names it (decision 285). */
export const ADMIN_ACTIONS = [
  'shop.pause',
  'shop.resume',
  'shop.note',
  'shop.payment',
  'shop.plan',
  'shop.add_days',
  'account.disable',
  'account.enable',
  'account.sign_out',
  'account.confirm',
  'account.password_email',
  'settings.subscription',
  'plan.create',
  'plan.update',
  'plan.retire',
  'plan.restore',
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export function isAdminAction(value: unknown): value is AdminAction {
  return typeof value === 'string' && (ADMIN_ACTIONS as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ Khayt's own set-up */

/**
 * What Khayt needs before a shop can subscribe by itself and someone who is stuck can go on
 * (decision 366), in the order to do it: a contact, the bank account, a plan with a price on the
 * subscription page, Khayt's emails, and someone outside who sees when it stops (decision 371).
 */
export const KHAYT_NEEDS = ['contact', 'bank', 'plan', 'emails', 'watch'] as const;
export type KhaytNeed = (typeof KHAYT_NEEDS)[number];

/** Which of them are still missing, in that order; none once Khayt is ready. */
export function khaytNeeds(has: {
  contact: { email: string | null; whatsapp: string | null };
  iban: string | null;
  /** The plans shops see */
  shownPrices: readonly { month: number | null; year: number | null }[];
  emails: boolean;
  /** A service outside the server asks whether Khayt works (src/domain/health.ts) */
  watched: boolean;
}): KhaytNeed[] {
  const done: Record<KhaytNeed, boolean> = {
    contact: has.contact.email !== null || has.contact.whatsapp !== null,
    bank: has.iban !== null,
    plan: has.shownPrices.some((p) => p.month !== null || p.year !== null),
    emails: has.emails,
    watch: has.watched,
  };
  return KHAYT_NEEDS.filter((need) => !done[need]);
}

/* ------------------------------------------------------------------ Lists */

export const SHOP_FILTERS = ['all', 'new', 'active', 'quiet', 'starting', 'paused', 'trial', 'subscribed', 'locked'] as const;
export type ShopFilter = (typeof SHOP_FILTERS)[number];

export function shopFilterOf(value: unknown): ShopFilter {
  return (SHOP_FILTERS as readonly unknown[]).includes(value) ? (value as ShopFilter) : 'all';
}

export const ACCOUNT_FILTERS = ['all', 'unconfirmed', 'off', 'noShop', 'admins'] as const;
export type AccountFilter = (typeof ACCOUNT_FILTERS)[number];

export function accountFilterOf(value: unknown): AccountFilter {
  return (ACCOUNT_FILTERS as readonly unknown[]).includes(value) ? (value as AccountFilter) : 'all';
}

/** A page asked for in an address (?page=3): 1 for anything that isn't a page number. */
export function pageOf(value: unknown): number {
  return Math.min(10_000, Math.max(1, Math.trunc(Number(value)) || 1));
}

/** One page of a list already filtered, newest first. */
export function pageSlice<T>(rows: readonly T[], page: number, size: number = ADMIN_PAGE_SIZE): { rows: T[]; more: boolean; total: number } {
  const start = (page - 1) * size;
  return { rows: rows.slice(start, start + size), more: rows.length > start + size, total: rows.length };
}

/* ------------------------------------------------------------------ A shop's use */

/** What the rules need to know about a shop (the figures of app_admin_shops), with its free days and paid time. */
export interface ShopUse extends ShopPlan {
  createdAt: Date;
  suspendedAt: Date | null;
  isDemo: boolean;
  customers: number;
  orders: number;
  invoices: number;
  /** Its last action in its own activity record, Khayt's own left out */
  lastActionAt: Date | null;
  /** The last day one of its people opened it */
  lastSeenAt: Date | null;
}

/** When the shop was last used: its last action, or the last day one of its people opened it; null when neither. */
export function lastUsed(shop: Pick<ShopUse, 'lastActionAt' | 'lastSeenAt'>): Date | null {
  const times = [shop.lastActionAt, shop.lastSeenAt].flatMap((d) => (d ? [d.getTime()] : []));
  return times.length ? new Date(Math.max(...times)) : null;
}

export type ShopState = 'paused' | 'active' | 'idle' | 'quiet';

/**
 * Paused; active when used in the last 7 days; quiet when not used for more than 14 (a shop never
 * used counts from the day it was made); idle in between.
 */
export function shopState(shop: Pick<ShopUse, 'createdAt' | 'suspendedAt' | 'lastActionAt' | 'lastSeenAt'>, now: Date): ShopState {
  if (shop.suspendedAt) return 'paused';
  const used = lastUsed(shop) ?? shop.createdAt;
  const days = (now.getTime() - used.getTime()) / DAY_MS;
  if (days <= SHOP_DAYS.active) return 'active';
  return days > SHOP_DAYS.quiet ? 'quiet' : 'idle';
}

export function isNewShop(shop: Pick<ShopUse, 'createdAt'>, now: Date): boolean {
  return now.getTime() - shop.createdAt.getTime() <= SHOP_DAYS.new * DAY_MS;
}

/** Getting started: no order yet, and not paused. */
export function isStarting(shop: Pick<ShopUse, 'suspendedAt' | 'orders'>): boolean {
  return !shop.suspendedAt && shop.orders === 0;
}

/** A new shop to help: still getting started some days after it was made, and not Khayt's demo. */
export function needsHelp(shop: Pick<ShopUse, 'createdAt' | 'suspendedAt' | 'orders' | 'isDemo'>, now: Date): boolean {
  return !shop.isDemo && isStarting(shop) && isNewShop(shop, now) && now.getTime() - shop.createdAt.getTime() >= HELP_AFTER_DAYS * DAY_MS;
}

/** A shop gone quiet: it made orders, then stopped being used (a shop that may leave). Never the demo. */
export function goneQuiet(shop: ShopUse, now: Date): boolean {
  return !shop.isDemo && shop.orders > 0 && shopState(shop, now) === 'quiet';
}

/** Where a shop stands with its subscription (decision 303); Khayt's demo shop has none. */
export type PlanState = 'trial' | 'subscribed' | 'locked';

export function planState(shop: ShopPlan, now: Date): PlanState | null {
  const access = shopAccess(shop, now);
  if (access.state === 'demo') return null;
  return access.state === 'trial' ? 'trial' : access.state === 'paid' ? 'subscribed' : 'locked';
}

export function shopInFilter(shop: ShopUse, filter: ShopFilter, now: Date): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'new':
      return isNewShop(shop, now);
    case 'active':
      return shopState(shop, now) === 'active';
    case 'quiet':
      return shopState(shop, now) === 'quiet';
    case 'starting':
      return isStarting(shop);
    case 'paused':
      return shop.suspendedAt !== null;
    // The subscription (decision 303): Khayt's demo shop is in none of these.
    case 'trial':
    case 'subscribed':
    case 'locked':
      return planState(shop, now) === filter;
  }
}

/** Of the shops made since a day (Khayt's demo left out): how many added a customer, made an order, issued an invoice. */
export interface Activation {
  shops: number;
  customers: number;
  orders: number;
  invoices: number;
}

export function activationOf(shops: readonly Pick<ShopUse, 'createdAt' | 'isDemo' | 'customers' | 'orders' | 'invoices'>[], since: Date): Activation {
  const made = shops.filter((s) => !s.isDemo && s.createdAt >= since);
  return {
    shops: made.length,
    customers: made.filter((s) => s.customers > 0).length,
    orders: made.filter((s) => s.orders > 0).length,
    invoices: made.filter((s) => s.invoices > 0).length,
  };
}

/** Pausing (decision 281): never Khayt's demo shop, nor one already paused. */
export function canPause(shop: { isDemo: boolean; suspendedAt: Date | null }): boolean {
  return !shop.isDemo && !shop.suspendedAt;
}

/* ------------------------------------------------------------------ Accounts */

export interface AccountFacts {
  email: string | null;
  emailVerifiedAt: Date | null;
  disabledAt: Date | null;
  /** Active places in shops */
  shops: number;
  admin: boolean;
}

export function accountInFilter(account: AccountFacts, filter: AccountFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'unconfirmed':
      return account.email !== null && account.emailVerifiedAt === null;
    case 'off':
      return account.disabledAt !== null;
    case 'noShop':
      return account.shops === 0;
    case 'admins':
      return account.admin;
  }
}

export type AccountAction = 'disable' | 'enable' | 'signOut' | 'confirm' | 'passwordEmail';

/**
 * What the console may do to an account (decisions 282 and 283). Nothing to an admin's: the admins
 * are managed on the server (decision 286). A turned-off account can only be turned on again.
 */
export function accountActions(account: AccountFacts & { sessions: number }, emailsOn: boolean): AccountAction[] {
  if (account.admin) return [];
  if (account.disabledAt) return ['enable'];
  const actions: AccountAction[] = ['disable'];
  if (account.sessions > 0) actions.push('signOut');
  if (account.email && !account.emailVerifiedAt) actions.push('confirm');
  if (account.email && emailsOn) actions.push('passwordEmail');
  return actions;
}

/* ------------------------------------------------------------------ What an admin types */

/** A search typed in a list: a name in any Arabic spelling, part of an email address, or a number written any way. */
export interface AdminQuery {
  text: string;
  /** The digits typed, without a leading zero, when the search is a number (three digits or more) */
  digits: string | null;
}

export function adminQuery(typed: unknown): AdminQuery | null {
  if (typeof typed !== 'string') return null;
  const text = searchKey(typed.slice(0, 200));
  if (!text) return null;
  const mobile = normalizeSaudiMobile(typed);
  const bare = toLatinDigits(typed).replace(/[\s\-().+]/g, '');
  const digits = mobile ? mobile.slice(1) : /^\d{3,}$/.test(bare) ? bare.replace(/^0+/, '') : null;
  return { text, digits: digits || null };
}

/** Whether a row matches the search: any of its names or email addresses holds the text, or a number holds the digits. */
export function matchesQuery(query: AdminQuery, texts: readonly (string | null | undefined)[]): boolean {
  return texts.some((value) => {
    if (!value) return false;
    if (searchKey(value).includes(query.text)) return true;
    return query.digits !== null && /^\+?\d+$/.test(value) && value.replace(/\D/g, '').includes(query.digits);
  });
}

export type TextCheck = { ok: true; text: string } | { ok: false; problem: 'empty' | 'long' };

/** A note or a reason as kept: its lines' ends made plain and its ends trimmed; never empty, never longer than `max`. */
export function cleanText(typed: unknown, max: number): TextCheck {
  const text = typeof typed === 'string' ? typed.replace(/\r\n?/g, '\n').trim() : '';
  if (!text) return { ok: false, problem: 'empty' };
  if ([...text].length > max) return { ok: false, problem: 'long' };
  return { ok: true, text };
}
