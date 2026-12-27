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

/** "22 ديسمبر 2027، 12:15 ص" / "22 Dec 2027, 12:15 am": a moment that may be in another year, such as the end of a shop's paid time. */
export function formatDateTimeYear(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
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

/** A month given as YYYY-MM, in full: "December 2026" / "ديسمبر 2026". */
export function formatMonth(month: string, locale: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(tag(locale), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15, 12)));
}

/**
 * Money from halalas, as the prototype shows it: "1,240 ر.س" / "SAR 1,240", with halalas only
 * when there are any ("15.50 ر.س"). Latin digits in both languages.
 */
export function formatMoney(halalas: number, locale: string): string {
  const riyals = Math.abs(halalas) / 100;
  const whole = Number.isInteger(riyals);
  const n = new Intl.NumberFormat('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(riyals);
  const sign = halalas < 0 ? '−' : '';
  return locale === 'en' ? `${sign}SAR ${n}` : `${sign}${n} ر.س`;
}

/** An amount that can go either way, such as a cash difference: +SAR 10, −SAR 20. */
export function signedMoney(halalas: number, locale: string): string {
  return halalas > 0 ? `+${formatMoney(halalas, locale)}` : formatMoney(halalas, locale);
}

/** Cloth, from centimetres: "6.4 م" / "6.4 m". */
export function formatMetres(cm: number, locale: string): string {
  const n = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Math.abs(cm) / 100);
  return `${cm < 0 ? '−' : ''}${n} ${locale === 'en' ? 'm' : 'م'}`;
}

/** A calendar day ("2026-12-19") at noon UTC, so formatting it in UTC can't move it to another day. */
function noonOf(day: string): Date {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/**
 * A calendar day as the prototype shows dates (fmtD): "Sat 19 Dec" / "السبت، 19 ديسمبر"; long:
 * "Saturday, 19 December 2026" / "السبت، 19 ديسمبر 2026".
 */
export function formatDay(day: string, locale: string, long = false): string {
  const options: Intl.DateTimeFormatOptions = long
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
    : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(tag(locale), options).format(noonOf(day));
}

/** A day's name: "Monday" / "الاثنين". */
export function formatWeekday(day: string, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), { weekday: 'long', timeZone: 'UTC' }).format(noonOf(day));
}

/** "19 ديسمبر" / "19 Dec", under a day's name in the fittings week. */
export function formatDayMonth(day: string, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(noonOf(day));
}

/** Days that follow each other: "9–12 مارس 2027" / "9 – 12 March 2027". One day alone is written as a date. */
export function formatDays(from: string, to: string, locale: string): string {
  return new Intl.DateTimeFormat(tag(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).formatRange(noonOf(from), noonOf(to));
}

/** A time of day ("17:00") as "5:00 م" / "5:00 pm". */
export function formatTime(time: string, locale: string): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return new Intl.DateTimeFormat(tag(locale), { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}
