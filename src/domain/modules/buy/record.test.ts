import { describe, expect, it } from 'vitest';
import { isShort, priceRise, priceSteps, recordOf, usualDays, type PastOrder } from './record';

const TODAY = '2026-12-20';
const order = (more: Partial<PastOrder> = {}): PastOrder => ({ sentOn: '2026-12-01', askedOn: '2026-12-04', cameOn: '2026-12-04', rolls: 3, shortRolls: 0, flaws: 0, ...more });

describe('a supplier’s record', () => {
  it('says nothing before three orders', () => {
    expect(recordOf([], TODAY)).toEqual({ judged: 0, onTime: 0, days: null, rolls: 0, shortRolls: 0, flaws: 0, verdict: 'unknown' });
    expect(recordOf([order(), order()], TODAY).verdict).toBe('unknown');
    expect(recordOf([order(), order(), order()], TODAY)).toEqual({ judged: 3, onTime: 3, days: 3, rolls: 9, shortRolls: 0, flaws: 0, verdict: 'good' });
  });

  it('counts an order late once its day has passed, whether it came since or not', () => {
    const late = recordOf([order(), order(), order({ cameOn: '2026-12-09' }), order({ cameOn: null })], TODAY);
    expect(late).toMatchObject({ judged: 4, onTime: 2, days: 4.7, verdict: 'earlier' });
    // One that isn't due yet says nothing.
    expect(recordOf([order(), order(), order({ askedOn: '2026-12-25', cameOn: null })], TODAY)).toMatchObject({ judged: 2, verdict: 'unknown' });
  });

  it('says to look at its goods once more than one roll in twenty came short or flawed', () => {
    const many = (more: Partial<PastOrder>) => recordOf([order({ rolls: 7 }), order({ rolls: 7 }), order({ rolls: 7, ...more })], TODAY).verdict;
    expect([many({ flaws: 1 }), many({ shortRolls: 1 }), many({ flaws: 1, shortRolls: 1 })]).toEqual(['good', 'good', 'check']);
    // Of a supplier of buttons, any.
    expect(recordOf([order({ rolls: 0 }), order({ rolls: 0 }), order({ rolls: 0, flaws: 1 })], TODAY).verdict).toBe('check');
  });

  it('leaves what the owner bought in person out of its time, and keeps what was wrong with it', () => {
    const inPerson = order({ sentOn: null, askedOn: null, flaws: 1 });
    expect(recordOf([order(), order(), order(), inPerson], TODAY)).toMatchObject({ judged: 3, onTime: 3, flaws: 1, verdict: 'check' });
  });

  it('knows a short roll from one measured differently', () => {
    expect([isShort(2_500, 2_480), isShort(2_500, 2_440), isShort(null, 2_000), isShort(2_500, null)]).toEqual([false, true, false, false]);
  });

  it('gives a new order the days its supplier usually takes', () => {
    expect([usualDays({ days: null }), usualDays({ days: 0 }), usualDays({ days: 3.2 })]).toEqual([null, 1, 4]);
  });
});

describe('what a thing costs over time', () => {
  it('says each price once, the latest first, and how far it moved', () => {
    const steps = priceSteps([{ on: '2026-12-01', price: 48_150 }, { on: '2026-06-01', price: 45_200 }, { on: '2026-09-01', price: 46_500 }, { on: '2026-07-01', price: 45_200 }]);
    expect(steps).toEqual([{ price: 48_150, since: '2026-12-01' }, { price: 46_500, since: '2026-09-01' }, { price: 45_200, since: '2026-06-01' }]);
    expect(priceRise(steps)).toBe(7);
  });

  it('says nothing of one that never moved, and counts a fall', () => {
    expect(priceRise(priceSteps([{ on: '2026-06-01', price: 100 }, { on: '2026-07-01', price: 100 }]))).toBe(0);
    expect(priceRise(priceSteps([{ on: '2026-06-01', price: 200 }, { on: '2026-07-01', price: 150 }]))).toBe(-25);
    expect(priceRise([])).toBe(0);
    // One that cost nothing at first: nothing to compare with.
    expect(priceRise(priceSteps([{ on: '2026-06-01', price: 0 }, { on: '2026-07-01', price: 150 }]))).toBe(0);
  });
});
