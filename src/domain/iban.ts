/** Bank account numbers (ISO 13616), as typed and as read. */
import { toLatinDigits } from './phone';

/**
 * An IBAN of any country as kept: without spaces, in capitals, its two check digits right (mod 97).
 * Typed with spaces, dashes, lowercase or Arabic digits; null when it isn't one.
 */
export function normalizeIban(typed: string): string | null {
  const text = toLatinDigits(typed).replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(text) || (text.startsWith('SA') && !/^SA\d{22}$/.test(text))) return null;
  const moved = `${text.slice(4)}${text.slice(0, 4)}`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of moved) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1 ? text : null;
}

/** A Saudi one: "SA", 2 check digits and 20 more. */
export function normalizeSaudiIban(typed: string): string | null {
  const iban = normalizeIban(typed);
  return iban?.startsWith('SA') ? iban : null;
}

/** An IBAN as read: in groups of four. */
export function ibanGroups(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, '$1 ');
}
