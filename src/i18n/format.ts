/**
 * Dates and numbers as the brief sets them: Gregorian calendar, Latin digits in both
 * languages, Riyadh time.
 */
export const TIME_ZONE = 'Asia/Riyadh';

const TAG: Record<string, string> = {
  ar: 'ar-SA-u-nu-latn-ca-gregory',
  en: 'en-GB-u-nu-latn-ca-gregory',
};

const tag = (locale: string) => TAG[locale] ?? TAG.ar;

/** "19 ديسمبر 2026" / "19 December 2026" */
export function formatDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE }).format(date);
}

/** "19 ديسمبر، 3:05 م" / "19 Dec, 3:05 pm" */
export function formatDateTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
    timeZone: TIME_ZONE,
  }).format(date);
}

/** The year of a moment in Riyadh: on 31 December after 9 pm UTC it is already next year there. */
export function riyadhYear(date: Date): number {
  return Number(new Intl.DateTimeFormat('en-u-nu-latn-ca-gregory', { year: 'numeric', timeZone: TIME_ZONE }).format(date));
}

/** "ديسمبر 2026" / "Dec 2026" */
export function formatMonthYear(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), { month: 'short', year: 'numeric', timeZone: TIME_ZONE }).format(date);
}
