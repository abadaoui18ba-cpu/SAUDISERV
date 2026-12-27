/**
 * Finding a customer by name or number (brief rule 13): Arabic names match however the
 * hamza, taa marbuta, alef maqsura and diacritics were typed, and a number matches in any
 * of the ways people write it.
 */
import { normalizeSaudiMobile, toLatinDigits } from './phone';

/** Harakat, shadda, sukun, superscript alef, Quranic marks, and the tatweel stretch. */
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g;

/**
 * A name reduced for comparison: no diacritics or tatweel; أ إ آ ٱ → ا; ة → ه; ى → ي;
 * Persian-keyboard ی ک → ي ك; Latin letters in lower case; hyphens as spaces, and single spaces.
 */
export function searchKey(text: string): string {
  return toLatinDigits(text)
    .normalize('NFC')
    .replace(MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .toLowerCase()
    .replace(/[\s\u2010-\u2015-]+/g, ' ')
    .trim();
}

/**
 * What a customer's name is found by, stored beside it: the name, and the name with its words
 * joined, since people write عبد الله and عبدالله, Al-Harbi and Alharbi, for the same name.
 */
export function nameKey(name: string): string {
  const key = searchKey(name);
  return key.includes(' ') ? `${key} ${key.replaceAll(' ', '')}` : key;
}

export type CustomerQuery =
  | { kind: 'all' }
  /** a whole Saudi mobile number: opens that customer, or offers to create one */
  | { kind: 'mobile'; mobile: string }
  /** part of a number: matched anywhere in the stored E.164 number */
  | { kind: 'digits'; digits: string }
  /** words of a name: each must appear in the name */
  | { kind: 'name'; words: string[] };

/** What the person typed in the search box, read as a number, part of one, or a name. */
export function parseCustomerQuery(typed: string): CustomerQuery {
  const text = searchKey(typed);
  if (!text) return { kind: 'all' };

  const compact = text.replace(/[\s\-().+]/g, '');
  if (/^\d+$/.test(compact)) {
    const mobile = normalizeSaudiMobile(compact);
    if (mobile) return { kind: 'mobile', mobile };
    // 05… and 009665… are written with a prefix that the stored +9665… doesn't contain.
    const digits = compact.startsWith('00') ? compact.slice(2) : compact.startsWith('0') ? compact.slice(1) : compact;
    return digits.length >= 3 ? { kind: 'digits', digits } : { kind: 'all' };
  }
  return { kind: 'name', words: text.split(' ').filter(Boolean) };
}
