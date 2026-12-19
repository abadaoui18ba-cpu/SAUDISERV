/**
 * Saudi mobile numbers (brief rule 1): typed at the counter as 05XXXXXXXX or +9665XXXXXXXX
 * (spaces, dashes and Arabic-Indic digits allowed), stored in E.164: +9665XXXXXXXX.
 */

const ARABIC_INDIC_ZERO = 0x0660; // ٠
const EASTERN_ARABIC_INDIC_ZERO = 0x06f0; // ۰ (Persian/Urdu keyboards)

/** Turns Arabic-Indic and Eastern Arabic-Indic digits into Latin digits. */
export function toLatinDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const base = code >= EASTERN_ARABIC_INDIC_ZERO ? EASTERN_ARABIC_INDIC_ZERO : ARABIC_INDIC_ZERO;
    return String(code - base);
  });
}

/** The E.164 form of a Saudi mobile number, or null if the text isn't one. */
export function normalizeSaudiMobile(input: string): string | null {
  let digits = toLatinDigits(input.trim()).replace(/[\s\-().\u200E\u200F]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('966')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return /^5\d{8}$/.test(digits) ? `+966${digits}` : null;
}

/** A stored number as people write it locally: 055 123 4821. */
export function formatSaudiMobile(e164: string): string {
  const local = e164.startsWith('+966') ? `0${e164.slice(4)}` : e164;
  return /^05\d{8}$/.test(local) ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : e164;
}
