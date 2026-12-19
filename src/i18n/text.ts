import type { Locale } from './config';

/**
 * Keeps an LTR run (a phone number, a code) in one piece inside Arabic text:
 * without it, "055 123 4821" in an RTL sentence shows its groups in reverse order.
 */
export function ltr(text: string): string {
  return `\u2066${text}\u2069`;
}

/**
 * Keeps a name typed in either script in one piece inside a sentence of the other: without it,
 * "Edit ماجد's details" can pull the apostrophe and the words around it into the wrong order.
 */
export function isolate(text: string): string {
  return `\u2068${text}\u2069`;
}

/** A shop's own name in the interface language; Arabic when it has no English name. */
export function localName(locale: string, nameAr: string, nameEn: string | null | undefined): string {
  return locale === 'en' && nameEn ? nameEn : nameAr;
}

export type { Locale };
