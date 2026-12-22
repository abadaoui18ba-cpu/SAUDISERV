/**
 * Customers and the people they order for (profiles). A customer belongs to one shop;
 * the mobile number is unique in that shop, and a customer may have none.
 */

import { formatSaudiMobile, normalizeSaudiMobile, toLatinDigits } from './phone';
import { NAME_MAX } from './shop';

/** How the shop reaches the customer: WhatsApp, SMS, or not at all (printed receipt). */
export const CHANNELS = ['whatsapp', 'sms', 'receipt'] as const;
export type Channel = (typeof CHANNELS)[number];

export function isChannel(value: unknown): value is Channel {
  return typeof value === 'string' && (CHANNELS as readonly string[]).includes(value);
}

/**
 * Who a profile is for. `size` is a standard size, for company accounts that order
 * uniforms by size rather than per person (the prototype's "Uniform size 10").
 */
export const RELATIONS = ['self', 'son', 'father', 'brother', 'relative', 'size'] as const;
export type Relation = (typeof RELATIONS)[number];

export function isRelation(value: unknown): value is Relation {
  return typeof value === 'string' && (RELATIONS as readonly string[]).includes(value);
}

export const NOTES_MAX = 500;
export const PO_MAX = 40;
/** A company's address, as its tax invoices print it. */
export const ADDRESS_MAX = 200;

/** Birth years the form accepts: from 100 years ago to this year. */
export function birthYearRange(thisYear: number): { min: number; max: number } {
  return { min: thisYear - 100, max: thisYear };
}

/**
 * Without a mobile number the shop can't message the customer: they collect with the
 * printed receipt, and marketing consent can't apply.
 */
export function contactRules(input: { mobile: string | null; channel: Channel; marketingConsent: boolean }): {
  channel: Channel;
  marketingConsent: boolean;
} {
  if (!input.mobile) return { channel: 'receipt', marketingConsent: false };
  return { channel: input.channel, marketingConsent: input.marketingConsent };
}

/** The form of a new customer, with the number or the name just searched for and not found. */
export function newCustomerHref(typed: string): string {
  const text = typed.trim();
  const mobile = normalizeSaudiMobile(text);
  if (mobile) return `/customers/new?mobile=${encodeURIComponent(formatSaudiMobile(mobile))}`;
  // Part of a number, or an order's, names nobody.
  if (!text || /\d/.test(toLatinDigits(text))) return '/customers/new';
  return `/customers/new?name=${encodeURIComponent(text.slice(0, NAME_MAX))}`;
}

/** The last four digits: screens show a customer's number masked (the prototype's +966 5• ••• 4821). */
export function mobileTail(e164: string | null): string | null {
  return e164 ? e164.slice(-4) : null;
}

/** A number as screens show it: only its last four digits. */
export function maskedMobile(tail: string): string {
  return `+966 5• ••• ${tail}`;
}

