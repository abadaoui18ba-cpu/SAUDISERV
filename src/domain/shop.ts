/**
 * A shop's identity numbers, as entered on its profile and printed on tax invoices (M6).
 */
import { toLatinDigits } from './phone';

const digitsOnly = (input: string) => toLatinDigits(input).replace(/[\s\-]/g, '');

/** Commercial registration (السجل التجاري) or unified number: 10 digits. */
export function normalizeCrNumber(input: string): string | null {
  const digits = digitsOnly(input);
  return /^\d{10}$/.test(digits) ? digits : null;
}

/** VAT registration number: 15 digits that start and end with 3 (ZATCA). */
export function normalizeVatNumber(input: string): string | null {
  const digits = digitsOnly(input);
  return /^3\d{13}3$/.test(digits) ? digits : null;
}

/** Longest shop, branch or person name we accept. */
export const NAME_MAX = 80;

/**
 * Whether a name holds a web address (http://, www, or a word, a dot and two letters or more,
 * like example.com, in any script). A shop's name goes into text messages, invitations to any
 * number among them, so it may not carry a link.
 */
export function hasWebAddress(name: string): boolean {
  return /:\/\/|www\.|[\p{L}\p{N}-]\.\p{L}{2,}/iu.test(name);
}

/** Shops one person may create: enough for a group of shops, and a brake on abuse. */
export const MAX_SHOPS_PER_PERSON = 5;

/** The branch every new shop starts with; the owner renames it or adds others in Setup. */
export const FIRST_BRANCH = { nameAr: 'الفرع الرئيسي', nameEn: 'Main branch', kind: 'showroom' } as const;
