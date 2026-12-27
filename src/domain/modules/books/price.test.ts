import { describe, expect, it } from 'vitest';
import { runAhead } from './ahead';
import { ageOf, reminderText } from './owed';
import { costingOf, leavesOf, marginTone } from './price';

describe('the price of a thobe', () => {
  /** Four metres at 20, buttons at 5, 35 of sewing; it carries 40 of the rent. */
  const thobe = { metre: 2_000, cm: 400, supplies: 500, work: 3_500, fixed: 4_000, vat: true };

  it('covers what it takes and its share, ending in five riyals', () => {
    // 80 + 5 + 35 + 40 = 160; with VAT 184, so 185. A quarter kept: 213.33, with VAT 245.33, so 250.
    expect(costingOf(thobe)).toEqual({ cloth: 8_000, direct: 12_000, floor: 18_500, fair: 25_000 });
    expect(costingOf({ ...thobe, vat: false })).toMatchObject({ floor: 16_000, fair: 21_500 });
  });

  it('leaves something, or doesn’t', () => {
    expect(leavesOf(23_000, { direct: 12_000 }, 4_000, true)).toEqual({ net: 20_000, vat: 3_000, before: 8_000, after: 4_000, share: 20 });
    expect(leavesOf(11_500, { direct: 12_000 }, 4_000, true).after).toBe(-6_000);
    expect(leavesOf(0, { direct: 12_000 }, 0, false).share).toBe(0);
    // The lowest price loses nothing, whatever it was rounded to.
    const c = costingOf(thobe);
    expect(leavesOf(c.floor, c, thobe.fixed, true).after).toBeGreaterThanOrEqual(0);
    expect(leavesOf(c.fair, c, thobe.fixed, true).share).toBeGreaterThanOrEqual(25);
  });

  it('is coloured by what it leaves', () => {
    expect([14, 15, 29, 30].map(marginTone)).toEqual(['bad', 'late', 'late', 'good']);
  });
});

describe('the cash ahead', () => {
  it('goes by the day, what goes out first, and finds the lowest', () => {
    const run = runAhead(1_000, [{ day: '2027-01-02', amount: 700, guess: true }, { day: '2027-01-02', amount: -900, guess: false }, { day: '2026-12-31', amount: -300, guess: false }, { day: '2027-01-09', amount: -100, guess: false }]);
    expect(run.rows.map((r) => r.amount)).toEqual([-300, -900, 700, -100]);
    expect(run.rows.map((r) => r.rest)).toEqual([700, -200, 500, 400]);
    expect(run.low).toEqual({ rest: -200, day: '2027-01-02' });
  });

  it('has no lowest when nothing is coming', () => {
    expect(runAhead(1_000, [])).toEqual({ rows: [], low: null });
  });
});

describe('what customers owe', () => {
  it('is new for thirty days, late for thirty more, then old', () => {
    expect([0, 30, 31, 60, 61].map(ageOf)).toEqual(['new', 'new', 'late', 'late', 'old']);
  });

  it('is asked for in the customer’s language, with the order and the amount', () => {
    const of = { name: 'Nasser', number: 'A-7', shop: 'Al Noor', amount: 'SAR 150.00' };
    expect(reminderText({ language: 'en', ...of })).toBe('Hello Nasser, a reminder of the balance on order A-7 at Al Noor: SAR 150.00. You can pay at the showroom or by transfer. Thank you.');
    expect(reminderText({ language: 'ar', ...of })).toContain('الطلب A-7 لدى Al Noor: SAR 150.00');
  });
});
