import { describe, expect, it } from 'vitest';
import {
  changedMeasures,
  checkMeasure,
  freshness,
  fromMm,
  isChild,
  measurementWarnings,
  parseMeasure,
  quickCheck,
  stepMeasure,
  toMm,
  type Measurements,
} from './measurements';
import { toLatinDigits } from './phone';

/** Khalid's current set in the prototype (core.js): 148 47 62 112 104 110 41 24 62 cm. */
const khalid: Measurements = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
const cm = (m: Partial<Record<keyof Measurements, number>>): Measurements =>
  ({ ...khalid, ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round((v as number) * 10)])) }) as Measurements;

describe('units', () => {
  it('shows millimetres in centimetres or inches, one decimal', () => {
    expect(fromMm(1480, 'cm')).toBe(148);
    expect(fromMm(465, 'cm')).toBe(46.5);
    expect(fromMm(1480, 'in')).toBe(58.3);
    expect(fromMm(410, 'in')).toBe(16.1);
  });

  it('stores what was typed in whole millimetres', () => {
    expect(toMm(46.5, 'cm')).toBe(465);
    expect(toMm(58.3, 'in')).toBe(1481);
  });

  it('reads Latin or Arabic digits, with a point or a comma, one decimal at most', () => {
    expect(parseMeasure('46.5', toLatinDigits)).toBe(46.5);
    expect(parseMeasure('٤٦٫٥', toLatinDigits)).toBe(46.5);
    expect(parseMeasure('46,5', toLatinDigits)).toBe(46.5);
    expect(parseMeasure(' 148 ', toLatinDigits)).toBe(148);
    for (const bad of ['', 'abc', '46.55', '-4', '1480.0.1', '1e2', '4 6']) expect(parseMeasure(bad, toLatinDigits)).toBeNull();
  });

  it('keeps the stored value when a measure is saved unchanged in inches', () => {
    // 148 cm shows as 58.3 in; 58.3 in is 148.1 cm. Saving it as shown must not change it.
    expect(checkMeasure('58.3', 'in', 1480, toLatinDigits)).toEqual({ ok: true, mm: 1480 });
    expect(checkMeasure('58.4', 'in', 1480, toLatinDigits)).toEqual({ ok: true, mm: 1483 });
  });

  it('refuses a mistyped measure outside 10 to 250 cm', () => {
    expect(checkMeasure('5', 'cm', null, toLatinDigits)).toEqual({ ok: false, reason: 'range' });
    expect(checkMeasure('251', 'cm', null, toLatinDigits)).toEqual({ ok: false, reason: 'range' });
    expect(checkMeasure('99', 'in', null, toLatinDigits)).toEqual({ ok: false, reason: 'range' });
    expect(checkMeasure('148', 'cm', null, toLatinDigits)).toEqual({ ok: true, mm: 1480 });
    expect(checkMeasure('x', 'cm', null, toLatinDigits)).toEqual({ ok: false, reason: 'format' });
  });

  it('lists the measures that changed', () => {
    expect(changedMeasures(khalid, khalid)).toEqual([]);
    expect(changedMeasures(khalid, { ...khalid, sleeve: 630, neck: 415 })).toEqual(['sleeve', 'neck']);
  });
});

describe('sanity warnings (rule 2, measWarn in ai.js)', () => {
  it('finds nothing wrong with the prototype customers', () => {
    expect(measurementWarnings(khalid)).toEqual([]);
    // Saud, 11: a child's thobe, where the adult cuff range doesn't apply.
    expect(measurementWarnings(cm({ length: 118, shoulder: 36, sleeve: 48, chest: 78, waist: 72, hip: 80, neck: 32, cuff: 19, hem: 48 }))).toEqual([]);
  });

  it('warns about a sleeve that does not fit the length', () => {
    expect(measurementWarnings(cm({ sleeve: 80 }))).toContain('sleeve');
    expect(measurementWarnings(cm({ sleeve: 45 }))).toContain('sleeve');
  });

  it('warns when chest and shoulder do not fit together', () => {
    expect(measurementWarnings(cm({ shoulder: 62 }))).toContain('chestShoulder');
    expect(measurementWarnings(cm({ chest: 140, waist: 120, hip: 130, hem: 70 }))).toContain('chestShoulder');
  });

  it('warns about the neck against the chest', () => {
    expect(measurementWarnings(cm({ neck: 30 }))).toContain('neck');
    expect(measurementWarnings(cm({ neck: 55 }))).toContain('neck');
  });

  it('warns when the hem is narrower than the hips', () => {
    expect(measurementWarnings(cm({ hem: 53.9 }))).toContain('hem');
    expect(measurementWarnings(cm({ hem: 54 }))).not.toContain('hem');
  });

  it('warns about an adult cuff outside 18 to 34 cm, but not a child cuff', () => {
    expect(measurementWarnings(cm({ cuff: 17 }))).toContain('cuff');
    expect(measurementWarnings(cm({ cuff: 35 }))).toContain('cuff');
    expect(measurementWarnings(cm({ length: 120, sleeve: 50, cuff: 17 }))).not.toContain('cuff');
  });

  it('asks to confirm a waist much larger than the chest', () => {
    expect(measurementWarnings(cm({ waist: 143 }))).toContain('waist');
    expect(measurementWarnings(cm({ waist: 142 }))).not.toContain('waist');
  });

  it('warns while a first sheet is being filled, once both measures of a check are typed', () => {
    expect(measurementWarnings({})).toEqual([]);
    expect(measurementWarnings({ length: 1600, shoulder: 800 })).toEqual([]);
    expect(measurementWarnings({ length: 1600, shoulder: 800, sleeve: 1800 })).toEqual(['sleeve']);
    expect(measurementWarnings({ length: 1600, shoulder: 800, sleeve: 1800, chest: 350 })).toEqual(['sleeve', 'chestShoulder']);
    // The adult cuff range waits for the length, which says whether the thobe is a child's.
    expect(measurementWarnings({ cuff: 170 })).toEqual([]);
    expect(measurementWarnings({ cuff: 170, length: 1600 })).toEqual(['cuff']);
    expect(measurementWarnings({ cuff: 170, length: 1200 })).toEqual([]);
  });
});

describe('out-of-date measurements (rule 3)', () => {
  const now = new Date('2026-12-19T09:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const year = (d: Date) => d.getUTCFullYear();

  it('keeps an adult set valid for 365 days', () => {
    expect(freshness({ takenAt: daysAgo(365), source: 'body' }, false, now)).toEqual({ state: 'valid', validDays: 365 });
    expect(freshness({ takenAt: daysAgo(366), source: 'body' }, false, now)).toEqual({ state: 'stale', validDays: 365 });
  });

  it('keeps a child set valid for 180 days', () => {
    expect(freshness({ takenAt: daysAgo(180), source: 'body' }, true, now)).toEqual({ state: 'valid', validDays: 180 });
    expect(freshness({ takenAt: daysAgo(181), source: 'sample' }, true, now)).toEqual({ state: 'stale', validDays: 180 });
  });

  it('treats an estimated set as not measured, however recent', () => {
    expect(freshness({ takenAt: now, source: 'estimate' }, false, now)).toEqual({ state: 'estimated' });
  });

  it('says when there is no set yet', () => {
    expect(freshness(null, false, now)).toEqual({ state: 'none' });
  });

  it('counts someone as a child until the year they turn 18, by birth year', () => {
    expect(isChild(2015, now, year)).toBe(true);
    expect(isChild(2009, now, year)).toBe(true);
    expect(isChild(2008, now, year)).toBe(false);
    expect(isChild(null, now, year)).toBe(false);
  });
});

describe('quick check (studio.js dzquick)', () => {
  it('replaces length, chest and sleeve and keeps the rest', () => {
    const result = quickCheck(khalid, { length: '148', chest: '113', sleeve: '62.5' }, toLatinDigits);
    expect(result).toEqual({ ok: true, bigChange: false, measurements: { ...khalid, chest: 1130, sleeve: 625 } });
  });

  it('suggests measuring everything again after a change of more than 3 cm', () => {
    expect(quickCheck(khalid, { length: '148', chest: '115.1', sleeve: '62' }, toLatinDigits)).toMatchObject({ ok: true, bigChange: true });
    expect(quickCheck(khalid, { length: '148', chest: '115', sleeve: '62' }, toLatinDigits)).toMatchObject({ ok: true, bigChange: false });
  });

  it('refuses values that are not centimetres between 20 and 220', () => {
    expect(quickCheck(khalid, { length: '1480', chest: '', sleeve: '19' }, toLatinDigits)).toEqual({
      ok: false,
      errors: { length: 'range', chest: 'format', sleeve: 'range' },
    });
  });
});

describe('plus and minus on the phone', () => {
  const step = (typed: string, direction: 1 | -1, unit: 'cm' | 'in' = 'cm') => stepMeasure(typed, direction, unit, toLatinDigits);

  it('moves half a unit at a time', () => {
    expect(step('148', 1)).toBe('148.5');
    expect(step('148.5', 1)).toBe('149');
    expect(step('148', -1)).toBe('147.5');
    expect(step('16.5', 1, 'in')).toBe('17');
  });

  it('puts a number between the halves on the next half up or down', () => {
    expect(step('41.3', 1)).toBe('41.5');
    expect(step('41.3', -1)).toBe('41');
    expect(step('41.8', 1)).toBe('42');
    expect(step('41.8', -1)).toBe('41.5');
  });

  it('reads Arabic digits and a decimal comma', () => {
    expect(step('١٤٨٫٥', 1)).toBe('149');
    expect(step('62,5', -1)).toBe('62');
  });

  it('stays within the measures a body can have', () => {
    expect(step('10', -1)).toBe('10');
    expect(step('250', 1)).toBe('250');
    expect(step('3.9', -1, 'in')).toBe('3.9');
  });

  it('waits for a number to be typed first', () => {
    expect(step('', 1)).toBeNull();
    expect(step('abc', -1)).toBeNull();
  });
});
