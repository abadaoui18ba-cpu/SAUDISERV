import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDateTimeYear, formatDays } from './format';

describe('a moment', () => {
  // 21 December 2027 at 9:15 pm UTC is 22 December, 12:15 am in Riyadh.
  const moment = new Date('2027-12-21T21:15:00Z');

  it('is written in Riyadh time with Latin digits, without the year when it is a recent one', () => {
    expect(formatDateTime(moment, 'en')).toBe('22 Dec, 12:15 am');
    expect(formatDateTime(moment, 'ar')).toBe('22 ديسمبر، 12:15 ص');
  });

  it('keeps its year when it may be in another year, such as the end of a paid time', () => {
    expect(formatDateTimeYear(moment, 'en')).toBe('22 Dec 2027, 12:15 am');
    expect(formatDateTimeYear(moment, 'ar')).toBe('22 ديسمبر 2027، 12:15 ص');
  });
});

describe('days that follow each other', () => {
  it('say their month and year once, where they can', () => {
    const said = (from: string, to: string) => [formatDays(from, to, 'ar'), formatDays(from, to, 'en')].map((s) => s.replace(/\s/g, ' '));
    expect(said('2027-03-09', '2027-03-12')).toEqual(['9–12 مارس 2027', '9 – 12 March 2027']);
    expect(said('2026-12-30', '2027-01-02')).toEqual(['30 ديسمبر 2026 – 2 يناير 2027', '30 December 2026 – 2 January 2027']);
    expect(said('2027-02-22', '2027-02-22')).toEqual(['22 فبراير 2027', '22 February 2027']);
  });
});
