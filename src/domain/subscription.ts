/**
 * Khayt's free trial and subscription (decisions 293 to 303): 3 free days from the moment a shop
 * is made, then the shop locks until Khayt's team confirms a payment, which opens it for a month
 * or a year. What a shop's state is at a moment, what the owner is told, how a confirmed payment
 * or added free days move the dates, and what Khayt's admins type in the console. Pure rules:
 * src/server/subscription.ts and src/server/admin/ apply them.
 */
import { normalizeEmail } from './accounts';
import { parsePrice } from './catalog';
import { normalizeSaudiMobile, toLatinDigits } from './phone';

/** Free days from the moment a shop is made (the database's default for tenants.trial_ends_at is the same). */
export const TRIAL_DAYS = 3;
/** The bar tells the owner when the paid time ends this many days before it does. */
export const RENEW_NOTICE_DAYS = 7;
/** Free days an admin adds at once (decision 298). */
export const EXTRA_DAYS = { min: 1, max: 30 } as const;
/** A transfer's reference, as the admin types it. */
export const REFERENCE_MAX = 120;
/** The bank's and the account holder's names. */
export const BANK_TEXT_MAX = 120;
/** The most a price may be: 100,000 SAR, in halalas (as a catalog price). */
export const PLAN_PRICE_MAX = 10_000_000;

export const PERIODS = ['month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

export function isPeriod(value: unknown): value is Period {
  return typeof value === 'string' && (PERIODS as readonly string[]).includes(value);
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Riyadh is UTC+3 all year: months are counted on its calendar (decision 17). */
const RIYADH_OFFSET_MS = 3 * HOUR_MS;

/** What the rules need to know of a shop. */
export interface ShopPlan {
  isDemo: boolean;
  trialStartsAt: Date;
  trialEndsAt: Date;
  /** When the time its payments cover ends; null until Khayt's team confirms one */
  paidUntil: Date | null;
}

/**
 * A shop's state at a moment: Khayt's demo shop is always open; a shop is open while its paid
 * time or its free days run (the paid time first, when both do); otherwise it is locked, since the
 * end of the later of the two.
 */
export type Access =
  | { open: true; state: 'demo' }
  | { open: true; state: 'paid'; endsAt: Date }
  | { open: true; state: 'trial'; startsAt: Date; endsAt: Date }
  | { open: false; state: 'trialOver' | 'paidOver'; since: Date };

export type AccessState = Access['state'];

export function shopAccess(shop: ShopPlan, now: Date): Access {
  if (shop.isDemo) return { open: true, state: 'demo' };
  const t = now.getTime();
  if (shop.paidUntil && shop.paidUntil.getTime() > t) return { open: true, state: 'paid', endsAt: shop.paidUntil };
  if (shop.trialEndsAt.getTime() > t) return { open: true, state: 'trial', startsAt: shop.trialStartsAt, endsAt: shop.trialEndsAt };
  const since = new Date(Math.max(shop.trialEndsAt.getTime(), shop.paidUntil?.getTime() ?? 0));
  return { open: false, state: shop.paidUntil ? 'paidOver' : 'trialOver', since };
}

/** When a new shop's free days end: TRIAL_DAYS after it was made (decision 293). */
export function trialEndsFrom(start: Date): Date {
  return new Date(start.getTime() + TRIAL_DAYS * DAY_MS);
}

export function isLocked(shop: ShopPlan, now: Date): boolean {
  return !shopAccess(shop, now).open;
}

/* ------------------------------------------------------------------ What the owner is told */

/** The bar at the top of the back office, for the owner (decision 299); null when there is nothing to say. */
export type PlanNotice = { kind: 'trial' | 'renew'; endsAt: Date; remaining: TimeLeft; urgent: boolean };

export function planNotice(access: Access, now: Date): PlanNotice | null {
  if (access.state !== 'trial' && access.state !== 'paid') return null;
  const ms = access.endsAt.getTime() - now.getTime();
  if (access.state === 'paid' && ms > RENEW_NOTICE_DAYS * DAY_MS) return null;
  return { kind: access.state === 'trial' ? 'trial' : 'renew', endsAt: access.endsAt, remaining: timeLeft(ms), urgent: ms <= DAY_MS };
}

/** Time left, in the units the owner reads: whole days, then hours, then minutes; never below a minute while some is left. */
export type TimeLeft = { unit: 'days' | 'hours' | 'minutes'; count: number };

export function timeLeft(ms: number): TimeLeft {
  if (ms >= DAY_MS) return { unit: 'days', count: Math.floor(ms / DAY_MS) };
  if (ms >= HOUR_MS) return { unit: 'hours', count: Math.floor(ms / HOUR_MS) };
  return { unit: 'minutes', count: Math.max(ms > 0 ? 1 : 0, Math.floor(ms / 60_000)) };
}

/** The trial ticket's clock (the design's four boxes): days, hours, minutes and seconds left. */
export function clockParts(ms: number): { days: number; hours: number; minutes: number; seconds: number } {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86_400), hours: Math.floor((s % 86_400) / 3_600), minutes: Math.floor((s % 3_600) / 60), seconds: s % 60 };
}

/** How many days the free trial runs, as the welcome page says it: 3, or more once Khayt's team added days. */
export function trialLength(startsAt: Date, endsAt: Date): number {
  return Math.max(1, Math.round((endsAt.getTime() - startsAt.getTime()) / DAY_MS));
}

/** How much of the free days has gone, from 0 to 1. */
export function trialProgress(startsAt: Date, endsAt: Date, now: Date): number {
  const span = endsAt.getTime() - startsAt.getTime();
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - startsAt.getTime()) / span));
}

/* ------------------------------------------------------------------ What Khayt's team does */

/** A moment a number of calendar months later in Riyadh; the 31st becomes the month's last day. */
export function addMonths(at: Date, months: number): Date {
  const local = new Date(at.getTime() + RIYADH_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const moved = Date.UTC(year, month, Math.min(local.getUTCDate(), lastDay), local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds(), local.getUTCMilliseconds());
  return new Date(moved - RIYADH_OFFSET_MS);
}

export const PERIOD_MONTHS: Record<Period, number> = { month: 1, year: 12 };

/**
 * The time a confirmed payment covers (decision 297): it follows on from the shop's free days or
 * paid time when they haven't ended, otherwise it starts now.
 */
export function paidTime(shop: Pick<ShopPlan, 'trialEndsAt' | 'paidUntil'>, period: Period, now: Date): { from: Date; until: Date } {
  const from = new Date(Math.max(now.getTime(), shop.trialEndsAt.getTime(), shop.paidUntil?.getTime() ?? 0));
  return { from, until: addMonths(from, PERIOD_MONTHS[period]) };
}

/** Whether free days can be added (decision 298): not to the demo shop, nor while a paid time runs. */
export function canAddDays(shop: ShopPlan, now: Date): boolean {
  return !shop.isDemo && !(shop.paidUntil && shop.paidUntil.getTime() > now.getTime());
}

/** The new end of the free days: counted from their end, or from now when they have ended. */
export function addedDays(shop: Pick<ShopPlan, 'trialEndsAt'>, days: number, now: Date): Date {
  return new Date(Math.max(now.getTime(), shop.trialEndsAt.getTime()) + days * DAY_MS);
}

/** A number of days typed or chosen: a whole number within the limits, or null. */
export function extraDaysOf(value: unknown): number | null {
  const text = typeof value === 'string' ? toLatinDigits(value).trim() : typeof value === 'number' ? String(value) : '';
  if (!/^\d{1,3}$/.test(text)) return null;
  const days = Number(text);
  return days >= EXTRA_DAYS.min && days <= EXTRA_DAYS.max ? days : null;
}

/* ------------------------------------------------------------------ The console's settings */

/** Khayt's subscription settings (decision 296), as kept: every field may be empty. */
export interface SubscriptionSettings {
  monthPrice: number | null;
  yearPrice: number | null;
  bankName: string | null;
  accountName: string | null;
  iban: string | null;
  contactEmail: string | null;
  /** A Saudi mobile number, in E.164 (+9665XXXXXXXX) */
  whatsapp: string | null;
}

export const NO_SETTINGS: SubscriptionSettings = { monthPrice: null, yearPrice: null, bankName: null, accountName: null, iban: null, contactEmail: null, whatsapp: null };

/** The price of a period, when typed. */
export function periodPrice(settings: Pick<SubscriptionSettings, 'monthPrice' | 'yearPrice'>, period: Period): number | null {
  return period === 'month' ? settings.monthPrice : settings.yearPrice;
}

/** What a year saves against twelve months, in halalas, when the year is the cheaper: null otherwise. */
export function yearSaving(settings: Pick<SubscriptionSettings, 'monthPrice' | 'yearPrice'>): number | null {
  if (settings.monthPrice === null || settings.yearPrice === null) return null;
  const saving = settings.monthPrice * 12 - settings.yearPrice;
  return saving > 0 ? saving : null;
}

/** Whether the bank account is complete enough to pay into: the IBAN at least. */
export function hasBankAccount(settings: SubscriptionSettings): boolean {
  return settings.iban !== null;
}

/** A price typed in riyals, to halalas: empty is no price; null when it isn't one. */
export function planPriceOf(typed: string): { ok: true; value: number | null } | { ok: false } {
  if (!typed.trim()) return { ok: true, value: null };
  const halalas = parsePrice(typed);
  return halalas !== null && halalas > 0 && halalas <= PLAN_PRICE_MAX ? { ok: true, value: halalas } : { ok: false };
}

/**
 * A Saudi IBAN as kept: "SA", 2 check digits and 20 more, without spaces, its check digits right
 * (ISO 13616, mod 97). Typed with spaces, dashes, lowercase or Arabic digits; null when it isn't one.
 */
export function normalizeIban(typed: string): string | null {
  const text = toLatinDigits(typed).replace(/[\s\u200e\u200f-]/g, '').toUpperCase();
  if (!/^SA\d{22}$/.test(text)) return null;
  const moved = `${text.slice(4)}${text.slice(0, 4)}`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of moved) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1 ? text : null;
}

/** An IBAN as read: in groups of four. */
export function ibanGroups(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, '$1 ');
}

/** The WhatsApp address of a Saudi mobile number. */
export function whatsappUrl(mobile: string): string | null {
  const e164 = normalizeSaudiMobile(mobile);
  return e164 ? `https://wa.me/${e164.slice(1)}` : null;
}

export const SETTINGS_FIELDS = ['monthPrice', 'yearPrice', 'bankName', 'accountName', 'iban', 'contactEmail', 'whatsapp'] as const;
export type SettingsField = (typeof SETTINGS_FIELDS)[number];
/** Why a field of the console's form was refused, as admin.errors names it. */
export type SettingsProblem = 'price' | 'iban' | 'whatsapp' | 'email' | 'tooLong';

export type SettingsCheck = { ok: true; settings: SubscriptionSettings } | { ok: false; problems: Partial<Record<SettingsField, SettingsProblem>> };

/**
 * The console's subscription form, checked (decision 296): prices in riyals, the bank's and the
 * holder's names, a Saudi IBAN, an email address and a Saudi mobile number for WhatsApp. Each may
 * be left empty, and then nothing shows for it; what is typed must be right.
 */
export function checkSettings(typed: Record<SettingsField, string>): SettingsCheck {
  const problems: Partial<Record<SettingsField, SettingsProblem>> = {};
  const price = (field: 'monthPrice' | 'yearPrice') => {
    const read = planPriceOf(typed[field]);
    if (!read.ok) problems[field] = 'price';
    return read.ok ? read.value : null;
  };
  const text = (field: 'bankName' | 'accountName') => {
    const value = typed[field].trim().replace(/\s+/g, ' ');
    if (value.length > BANK_TEXT_MAX) problems[field] = 'tooLong';
    return value || null;
  };
  const read = <T>(field: SettingsField, problem: SettingsProblem, normalize: (value: string) => T | null): T | null => {
    const value = typed[field].trim();
    if (!value) return null;
    const normal = normalize(value);
    if (normal === null) problems[field] = problem;
    return normal;
  };
  const settings: SubscriptionSettings = {
    monthPrice: price('monthPrice'),
    yearPrice: price('yearPrice'),
    bankName: text('bankName'),
    accountName: text('accountName'),
    iban: read('iban', 'iban', normalizeIban),
    contactEmail: read('contactEmail', 'email', normalizeEmail),
    whatsapp: read('whatsapp', 'whatsapp', normalizeSaudiMobile),
  };
  return Object.keys(problems).length ? { ok: false, problems } : { ok: true, settings };
}
