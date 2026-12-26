import { describe, expect, it } from 'vitest';
import { addDays, addWorkDays, daysBetween, isDay, parseTime, quarterOf, riyadhDay, riyadhMoment, riyadhTime, weekdayOf, type Weekday } from './calendar';

const SAT_TO_THU: Weekday[] = [6, 0, 1, 2, 3, 4];

describe('days in Riyadh', () => {
  it('turns over at midnight Riyadh time, three hours before UTC', () => {
    expect(riyadhDay(new Date('2026-12-19T20:59:00Z'))).toBe('2026-12-19');
    expect(riyadhDay(new Date('2026-12-19T21:00:00Z'))).toBe('2026-12-20');
    expect(riyadhTime(new Date('2026-12-19T14:05:00Z'))).toBe('17:05');
  });

  it('gives the moment a Riyadh day and time begin', () => {
    expect(riyadhMoment('2026-12-20', '17:00').toISOString()).toBe('2026-12-20T14:00:00.000Z');
    expect(riyadhMoment('2026-12-20').toISOString()).toBe('2026-12-19T21:00:00.000Z');
  });

  it('counts days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-19', '2026-12-20')).toBe(1);
    expect(daysBetween('2026-12-19', '2026-12-18')).toBe(-1);
    expect(daysBetween('2026-12-19', '2027-12-19')).toBe(365);
  });

  it('knows the day of the week', () => {
    expect(weekdayOf('2026-12-19')).toBe(6); // Saturday
    expect(weekdayOf('2026-12-25')).toBe(5); // Friday
  });

  it('accepts only real days', () => {
    expect(isDay('2026-12-19')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2026-1-1')).toBe(false);
    expect(isDay('19/12/2026')).toBe(false);
  });
});

describe('the quarter of a VAT return', () => {
  it('has its first and its last day', () => {
    expect(quarterOf('2026-12-26')).toEqual({ year: 2026, n: 4, from: '2026-10-01', to: '2026-12-31' });
    expect(quarterOf('2026-01-01')).toEqual({ year: 2026, n: 1, from: '2026-01-01', to: '2026-03-31' });
    expect(quarterOf('2027-02-10', 1)).toEqual({ year: 2026, n: 4, from: '2026-10-01', to: '2026-12-31' });
    expect(quarterOf('2027-02-10', 5)).toMatchObject({ year: 2025, n: 4 });
    expect(quarterOf('2028-05-01', 1).to).toBe('2028-03-31');
  });
});

describe('working days (decision 6)', () => {
  it('skips the days the shop is closed', () => {
    // Saturday 19 December + 5 working days is Thursday; the sixth skips Friday.
    expect(addWorkDays('2026-12-19', 5, SAT_TO_THU)).toBe('2026-12-24');
    expect(addWorkDays('2026-12-19', 6, SAT_TO_THU)).toBe('2026-12-26');
    expect(addWorkDays('2026-12-24', 1, SAT_TO_THU)).toBe('2026-12-26');
  });

  it('counts from the next day, also when today is a day off', () => {
    expect(addWorkDays('2026-12-25', 1, SAT_TO_THU)).toBe('2026-12-26');
    expect(addWorkDays('2026-12-19', 0, SAT_TO_THU)).toBe('2026-12-19');
  });

  it('counts every day when no working day is set', () => {
    expect(addWorkDays('2026-12-24', 2, [])).toBe('2026-12-26');
  });
});

describe('a time of day', () => {
  it('reads what the time field sends and what people type', () => {
    expect(parseTime('17:00')).toBe('17:00');
    expect(parseTime('5:30')).toBe('05:30');
    expect(parseTime('١٧:٣٠')).toBe('17:30');
  });

  it('refuses anything else', () => {
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('17:60')).toBeNull();
    expect(parseTime('17')).toBeNull();
    expect(parseTime('')).toBeNull();
  });
});
