import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDateTimeYear } from './format';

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
