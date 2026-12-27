import { describe, expect, it } from 'vitest';
import type { RollLeft } from './plan';
import { byTurn, runsLow, standingOf, type Hold } from './standing';

const rolls = (...cms: number[]): RollLeft[] => cms.map((cm, i) => ({ id: `r${i + 1}`, number: i + 1, lot: 'A', cm }));
const hold = (number: number, pieces: number, more: Partial<Hold> = {}): Hold => ({ itemId: `i${number}`, clothId: 'c', pieces, pieceCm: 300, atCutting: false, promisedOn: '2026-12-30', number, ...more });

describe('the turn of the orders that wait', () => {
  it('is what the cutter has now, then the day promised, then the order taken first', () => {
    const holds = [hold(4, 1), hold(1, 1, { promisedOn: '2027-01-05' }), hold(3, 1), hold(2, 1, { atCutting: true, promisedOn: '2027-02-01' })];
    expect([...holds].sort(byTurn).map((h) => h.number)).toEqual([2, 3, 4, 1]);
  });
});

describe('where a cloth stands', () => {
  it('takes what is held off what is free, and counts what the rest makes', () => {
    const { standing, plans } = standingOf({ minCm: 700, rolls: rolls(2250, 920) }, [hold(1, 2)], 300);
    expect(standing).toMatchObject({ leftCm: 3170, heldCm: 600, freeCm: 2570, missing: 0, shortCm: 0, makes: 8, state: 'enough' });
    expect(plans.get('i1')?.cuts).toEqual([{ id: 'r2', number: 2, lot: 'A', pieces: 2, cm: 600 }]);
    expect(standing.leftCm).toBe(standing.heldCm + standing.freeCm);
  });

  it('never promises the same cloth to two orders: the later one is short', () => {
    const { standing, plans } = standingOf({ minCm: null, rolls: rolls(650) }, [hold(2, 2, { promisedOn: '2027-01-09' }), hold(1, 1)], 300);
    expect(plans.get('i1')).toMatchObject({ fits: 1, missing: 0 });
    expect(plans.get('i2')).toMatchObject({ fits: 1, missing: 1 });
    expect(standing).toMatchObject({ state: 'short', missing: 1, shortCm: 300, heldCm: 600, freeCm: 50, makes: 0 });
  });

  it('warns by what is free, not by what is on the shelf', () => {
    expect(standingOf({ minCm: 1000, rolls: rolls(1500) }, [], 300).standing.state).toBe('enough');
    expect(standingOf({ minCm: 1000, rolls: rolls(1500) }, [hold(1, 2)], 300).standing.state).toBe('low');
    expect(standingOf({ minCm: null, rolls: rolls(10) }, [], 300).standing.state).toBe('enough');
  });

  it('says that none is left, and asks for more only where the shop wants some', () => {
    const none = standingOf({ minCm: null, rolls: rolls(0) }, [], null).standing;
    expect(none).toMatchObject({ state: 'none', makes: null, leftCm: 0 });
    expect([runsLow('none', null), runsLow('none', 500), runsLow('low', 500), runsLow('short', null), runsLow('enough', 500)]).toEqual([false, true, true, true, false]);
  });
});
