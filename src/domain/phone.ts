/**
 * Saudi mobile numbers (brief rule 1): typed at the counter as 05XXXXXXXX or +9665XXXXXXXX
 * (spaces, dashes and Arabic-Indic digits allowed), stored in E.164: +9665XXXXXXXX.
 */

const ARABIC_INDIC_ZERO = 0x0660; // ٠
const EASTERN_ARABIC_INDIC_ZERO = 0x06f0; // ۰ (Persian/Urdu keyboards)

/**
 * Characters nobody sees: a number copied from WhatsApp or a contact card comes wrapped in direction
 * marks, and one copied from a web page may hide a zero-width space.
 */
const UNSEEN = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** Turns Arabic-Indic and Eastern Arabic-Indic digits into Latin digits, and leaves out what nobody sees. */
export function toLatinDigits(text: string): string {
  return text.replace(UNSEEN, '').replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const base = code >= EASTERN_ARABIC_INDIC_ZERO ? EASTERN_ARABIC_INDIC_ZERO : ARABIC_INDIC_ZERO;
    return String(code - base);
  });
}

/** The E.164 form of a Saudi mobile number, or null if the text isn't one. */
export function normalizeSaudiMobile(input: string): string | null {
  let digits = toLatinDigits(input).replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('966')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return /^5\d{8}$/.test(digits) ? `+966${digits}` : null;
}

/** A mobile number anywhere, for a supplier abroad: a Saudi one as above, or another with its country's code (+971 50 123 4567, 00971…). E.164, or null. */
export function normalizeMobile(input: string): string | null {
  const saudi = normalizeSaudiMobile(input);
  if (saudi) return saudi;
  const typed = toLatinDigits(input).replace(/[\s\-().]/g, '').replace(/^00/, '+');
  return /^\+(?!966)[1-9]\d{7,14}$/.test(typed) ? typed : null;
}

/** The WhatsApp address of a Saudi mobile number. */
export function whatsappUrl(mobile: string): string | null {
  const e164 = normalizeSaudiMobile(mobile);
  return e164 ? `https://wa.me/${e164.slice(1)}` : null;
}

/** A stored number as people write it locally: 055 123 4821. */
export function formatSaudiMobile(e164: string): string {
  const local = e164.startsWith('+966') ? `0${e164.slice(4)}` : e164;
  return /^05\d{8}$/.test(local) ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : e164;
}

/**
 * Any Saudi phone a shop gives out: mobile, landline (011 234 5678), unified 9200 number or
 * toll-free 800 number. Returned in E.164, or null.
 */
export function normalizeSaudiPhone(input: string): string | null {
  const mobile = normalizeSaudiMobile(input);
  if (mobile) return mobile;
  let digits = toLatinDigits(input).replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('966')) digits = digits.slice(3);
  if (/^9200\d{5}$/.test(digits) || /^800\d{7}$/.test(digits)) return `+966${digits}`;
  if (digits.startsWith('0')) digits = digits.slice(1);
  return /^1[1-7]\d{7}$/.test(digits) ? `+966${digits}` : null;
}

/** A stored phone as people write it locally. */
export function formatSaudiPhone(e164: string): string {
  if (!e164.startsWith('+966')) return e164;
  const n = e164.slice(4);
  if (/^5\d{8}$/.test(n)) return formatSaudiMobile(e164);
  if (/^9200\d{5}$/.test(n)) return `${n.slice(0, 4)} ${n.slice(4)}`;
  if (/^800\d{7}$/.test(n)) return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  if (/^1[1-7]\d{7}$/.test(n)) return `0${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
  return e164;
}
