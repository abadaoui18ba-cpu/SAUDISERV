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

/**
 * What a shop said about VAT (decision 350): that it is registered, by giving its number; that it
 * isn't; or nothing yet. Only a registered shop's prices include VAT, and only it issues tax invoices.
 */
export type VatStatus = 'registered' | 'notRegistered' | 'unsaid';

export function vatStatus(shop: { vatNumber: string | null; noVat: boolean }): VatStatus {
  if (shop.vatNumber) return 'registered';
  return shop.noVat ? 'notRegistered' : 'unsaid';
}

/** Longest shop, branch or person name we accept. */
export const NAME_MAX = 80;

/** A title and its dot, typed without a space before the name (Dr.Khalid): no address. */
const TITLES = /(^|\s)(dr|mr|mrs|ms|eng|prof|st)\./giu;
/** http://, www, or a word, a dot and two Latin letters or more, like example.com. */
const LATIN_ADDRESS = /:\/\/|www\.|[\p{L}\p{N}-]\.[a-z]{2,}/iu;
/** The endings of web addresses written in Arabic letters. After any other word a dot is a title's: د.محمد, م.خالد. */
const ARABIC_ADDRESS = /[\p{L}\p{N}-]\.(?:السعودية|السعوديه|امارات|الاردن|عمان|قطر|مصر|البحرين|الكويت|اليمن|فلسطين|تونس|سورية|المغرب|الجزائر|عراق|موريتانيا|شبكة|موقع|بازار|كوم|عرب|ابوظبي)(?!\p{L})/u;

/**
 * Whether a name holds a web address, in Latin or Arabic letters. A shop's name goes into text
 * messages, invitations to any number among them, and a person's into Khayt's emails, so neither
 * may carry a link.
 */
export function hasWebAddress(name: string): boolean {
  return LATIN_ADDRESS.test(name.replace(TITLES, '$1$2 ')) || ARABIC_ADDRESS.test(name);
}

/** Shops one person may create: enough for a group of shops, and a brake on abuse. */
export const MAX_SHOPS_PER_PERSON = 5;

/** The branch every new shop starts with; the owner renames it or adds others in Setup. */
export const FIRST_BRANCH = { nameAr: 'الفرع الرئيسي', nameEn: 'Main branch', kind: 'showroom' } as const;
