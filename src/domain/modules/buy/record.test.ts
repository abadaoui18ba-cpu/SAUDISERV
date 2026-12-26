import { describe, expect, it } from 'vitest';
import { isShort, recordOf, usualDays, type PastOrder } from './record';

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
