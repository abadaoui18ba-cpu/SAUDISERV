import { describe, expect, it } from 'vitest';
import { isMonth, lastOf, monthAfter } from '../../calendar';
import { insuranceOf, insuranceRates } from './insurance';
import { mayApprove, payOf, serviceDays, unpaidThirtieths, type PayAsked } from './pay';
import { serviceAward } from './service';

const asked: PayAsked = {
  kind: 'month', basic: 3_000_00, housing: 1_000_00, other: 0, insurance: 'none', days: 30, absentDays: 0, unpaidDays: 0, overtimeMinutes: 0, pieces: 0, rate: 0, added: 0, taken: 0, advance: null, on: '2026-12-01',
};
const pay = (more: Partial<PayAsked> = {}) => payOf({ ...asked, ...more });

describe('a month’s pay', () => {
  it('is the wage, less the days not worked, and more for the hours after the day', () => {
    expect(pay()).toMatchObject({ gross: 4_000_00, net: 4_000_00 });
    expect(pay({ absentDays: 2, unpaidDays: 1 })).toMatchObject({ absence: 26_667, unpaid: 13_333, net: 4_000_00 - 40_000 });
    // An hour: 4,000 ÷ 240 of the wage, and half of 3,000 ÷ 240 besides.
    expect(pay({ overtimeMinutes: 60 }).overtime).toBe(2_292);
    expect(pay({ overtimeMinutes: 600 }).overtime).toBe(22_917);
  });

  it('is of the days somebody was here, never less than nothing', () => {
    expect(pay({ days: 15 })).toMatchObject({ basic: 1_500_00, housing: 500_00, gross: 2_000_00 });
    expect(pay({ days: 3, absentDays: 30 })).toMatchObject({ absence: 400_00, net: 0 });
    expect(pay({ days: 0, insurance: 'saudi' })).toMatchObject({ net: 0, insurance: 0, shopInsurance: 0 });
  });

  it('adds days of the month before that nobody paid, and gives back leave that was taken off for nothing', () => {
    expect(pay({ days: 36 })).toMatchObject({ basic: 3_600_00, housing: 1_200_00, gross: 4_800_00 });
    expect(pay({ unpaidDays: -3 })).toMatchObject({ unpaid: -400_00, gross: 4_400_00, net: 4_400_00 });
    expect(pay({ unpaidDays: -3, absentDays: 40 })).toMatchObject({ absence: 4_400_00, net: 0 });
  });

  it('counts pieces only for somebody paid by them, and no overtime', () => {
    expect(pay({ kind: 'piece', basic: 800_00, housing: 0, pieces: 64, rate: 25_00, overtimeMinutes: 600 })).toMatchObject({ piecePay: 1_600_00, overtime: 0, net: 2_400_00 });
    expect(pay({ pieces: 64, rate: 25_00 })).toMatchObject({ piecePay: 0, pieces: 0, rate: 0 });
  });

  it('takes an advance back by no more than a tenth of the wage, unless they agreed to more in writing', () => {
    const advance = { rest: 2_000_00, monthly: 1_000_00, agreed: false };
    expect(pay({ advance })).toMatchObject({ instalment: 400_00, net: 3_600_00 });
    expect(pay({ advance: { ...advance, agreed: true } }).instalment).toBe(1_000_00);
    expect(pay({ advance: { ...advance, agreed: true, monthly: 3_000_00 } }).instalment).toBe(2_000_00);
    expect(pay({ advance: { ...advance, rest: 150_00 } }).instalment).toBe(150_00);
  });

  it('never takes more than half of it, and says when a deduction would', () => {
    expect(pay({ taken: 1_800_00, advance: { rest: 5_000_00, monthly: 500_00, agreed: true } })).toMatchObject({ instalment: 200_00, tooMuch: false });
    expect(pay({ taken: 2_100_00 })).toMatchObject({ tooMuch: true });
    expect(pay({ insurance: 'saudi', taken: 1_700_00 })).toMatchObject({ insurance: 390_00, tooMuch: true });
  });
});

describe('leave without pay', () => {
  it('takes a thirtieth for a day, all of a month they were away, and never a day that was worked', () => {
    expect(unpaidThirtieths(30, 31, 0)).toBe(0);
    expect(unpaidThirtieths(30, 31, 5)).toBe(5);
    expect(unpaidThirtieths(30, 31, 31)).toBe(30);
    expect(unpaidThirtieths(30, 28, 28)).toBe(30);
    // One day worked of 31: a day is paid.
    expect(unpaidThirtieths(30, 31, 30)).toBe(29);
    expect(unpaidThirtieths(10, 10, 10)).toBe(10);
    expect(unpaidThirtieths(1, 2, 1)).toBe(0);
  });
});

describe('the insurance', () => {
  it('follows the law’s rates on the day, the new law’s going up each July', () => {
    expect(insuranceRates('foreign', '2026-12-01')).toEqual({ own: 0, shop: 200 });
    expect(insuranceRates('saudi', '2026-12-01')).toEqual({ own: 975, shop: 1175 });
    expect(insuranceRates('saudi_new', '2026-06-30')).toEqual({ own: 1025, shop: 1225 });
    expect(insuranceRates('saudi_new', '2026-07-01')).toEqual({ own: 1075, shop: 1275 });
    expect(insuranceRates('none', '2026-12-01')).toEqual({ own: 0, shop: 0 });
  });

  it('is worked on the basic wage and the housing, within the law’s least and most', () => {
    expect(insuranceOf('saudi', 3_000_00, 1_000_00, '2026-12-01')).toMatchObject({ wage: 4_000_00, own: 390_00, shop: 470_00 });
    expect(insuranceOf('foreign', 300_00, 0, '2026-12-01')).toMatchObject({ wage: 400_00, own: 0, shop: 8_00 });
    expect(insuranceOf('saudi', 60_000_00, 0, '2026-12-01').wage).toBe(45_000_00);
    expect(insuranceOf('foreign', 0, 0, '2026-12-01')).toMatchObject({ wage: 0, shop: 0 });
  });
});

describe('the month', () => {
  it('knows months, their last day and the one after', () => {
    expect([isMonth('2026-12'), isMonth('2026-13'), isMonth('26-12')]).toEqual([true, false, false]);
    expect([monthAfter('2026-12'), monthAfter('2026-01', -1), monthAfter('2026-03', -15)]).toEqual(['2027-01', '2025-12', '2024-12']);
    expect([lastOf('2028-02'), lastOf('2026-02'), lastOf('2026-12')]).toEqual(['2028-02-29', '2026-02-28', '2026-12-31']);
  });

  it('counts the days somebody was here in a month of thirty', () => {
    expect(serviceDays('2026-12', null, null)).toBe(30);
    expect(serviceDays('2026-12', '2026-12-16', null)).toBe(15);
    expect(serviceDays('2026-12', '2026-12-31', null)).toBe(1);
    expect(serviceDays('2026-12', '2020-01-01', '2026-12-10')).toBe(10);
    expect(serviceDays('2026-02', '2020-01-01', '2026-02-28')).toBe(30);
    expect([serviceDays('2026-12', '2027-01-01', null), serviceDays('2026-12', null, '2026-11-30')]).toEqual([0, 0]);
  });

  it('can be agreed to in its last week, or after it', () => {
    expect([mayApprove('2026-12', '2026-12-24'), mayApprove('2026-12', '2026-12-25'), mayApprove('2026-12', '2027-02-01')]).toEqual([false, true, true]);
  });
});

describe('what somebody is due when they leave', () => {
  const award = (from: string, to: string, why: 'ended' | 'resigned') => { const a = serviceAward(3_000_00, from, to, why); return [a.share, a.award]; };

  it('is half a month for each of the first five years, and a month for each after', () => {
    expect(award('2022-01-01', '2025-12-30', 'ended')).toEqual(['all', 6_000_00]);
    expect(serviceAward(3_000_00, '2019-01-03', '2025-12-31', 'ended')).toMatchObject({ share: 'all', full: 13_500_00, award: 13_500_00 });
  });

  it('is less for somebody who resigned before ten years', () => {
    expect(award('2025-06-01', '2026-12-01', 'resigned')).toEqual(['none', 0]);
    expect(award('2022-01-01', '2025-12-30', 'resigned')).toEqual(['third', 2_000_00]);
    expect(award('2019-01-03', '2025-12-31', 'resigned')).toEqual(['twoThirds', 9_000_00]);
    expect(award('2010-01-01', '2026-12-01', 'resigned')[0]).toBe('all');
  });
});
