import { describe, expect, it } from 'vitest';
import { clothCountedAt, countsHaveIt, measuredSince, movesOf, putRight, type Move, type Part } from './counted';

const at = (hour: number) => new Date(Date.UTC(2026, 11, 25, hour));
const part = (id: string, amount: number, hour: number): Part => ({ id, amount, cutAt: at(hour) });
const measured = (hours: Record<string, number>) => new Map(Object.entries(hours).map(([id, hour]) => [id, { countedAt: at(hour) }]));
const never = measured({});

/** What each roll has once the movements are written, in their order: none may go under nothing on the way. */
function played(left: Record<string, number>, moves: readonly Move[]): Record<string, number> {
  const now = { ...left };
  for (const m of moves) {
    now[m.id] = (now[m.id] ?? 0) + m.amount;
    expect(now[m.id]).toBeGreaterThanOrEqual(0);
  }
  return now;
}

describe('a measure', () => {
  it('has in it what was cut until then', () => {
    expect(measuredSince(null, at(9))).toBe(false);
    expect(measuredSince(at(8), at(9))).toBe(false);
    expect(measuredSince(at(9), at(9))).toBe(true);
    expect(measuredSince(at(10), at(9))).toBe(true);
  });
});

describe('a cut put right', () => {
  const cut = (id: string, ...lengths: [number, number][]) => ({ id, lengths: lengths.map(([cm, hour]) => ({ cm, cutAt: at(hour) })) });
  const said = (rolls: Record<string, number>) => Object.entries(rolls).map(([id, cm]) => ({ id, cm }));

  it('for another length of the same roll changes the last one that was cut', () => {
    const before = [cut('a', [300, 9], [60, 11])];
    expect(putRight(before, said({ a: 350 }))).toEqual([part('a', 300, 9), part('a', 50, 11)]);
    expect(putRight(before, said({ a: 400 }))).toEqual([part('a', 300, 9), part('a', 100, 11)]);
    expect(putRight(before, said({ a: 280 }))).toEqual([part('a', 280, 9)]);
    expect(putRight([cut('a', [300, 9])], said({ a: 320 }))).toEqual([part('a', 320, 9)]);
  });

  it('for another roll was cut when the one it takes the place of was', () => {
    expect(putRight([cut('a', [300, 9])], said({ b: 320 }))).toEqual([part('b', 320, 9)]);
    // Only the sleeve came off another roll.
    expect(putRight([cut('a', [300, 9]), cut('g', [60, 11])], said({ a: 300, h: 55 }))).toEqual([part('a', 300, 9), part('h', 55, 11)]);
    // Both did, in whatever order they are typed.
    expect(putRight([cut('a', [300, 9]), cut('g', [60, 11])], said({ h: 60, b: 300 }))).toEqual([part('h', 60, 11), part('b', 300, 9)]);
    // The thobe came off the roll that only its sleeve was said of.
    expect(putRight([cut('a', [300, 9]), cut('g', [60, 11])], said({ g: 360 }))).toEqual([part('g', 60, 11), part('g', 300, 9)]);
  });

  it('for one roll more was cut with the first', () => {
    expect(putRight([cut('a', [300, 9], [60, 11])], said({ a: 360, b: 20 }))).toEqual([part('a', 300, 9), part('a', 60, 11), part('b', 20, 9)]);
  });
});

describe('the movements of a cut', () => {
  it('come off the rolls, and go back to them, each with the moment it was cut', () => {
    expect(movesOf({ cut: [part('a', 300, 9), part('b', 200, 9)] }, never)).toEqual([{ id: 'b', kind: 'cut', amount: -200, cutAt: at(9) }, { id: 'a', kind: 'cut', amount: -300, cutAt: at(9) }]);
    expect(movesOf({ back: [part('a', 300, 9)] }, never)).toEqual([{ id: 'a', kind: 'back', amount: 300, cutAt: at(9) }]);
  });

  it('leave a roll that was measured after the cut as it was found', () => {
    // It was finished when it was measured, and the cut is told only now.
    const told = movesOf({ cut: [part('a', 300, 9)] }, measured({ a: 10 }));
    expect(told).toEqual([{ id: 'a', kind: 'count', amount: 300, cutAt: null }, { id: 'a', kind: 'cut', amount: -300, cutAt: at(9) }]);
    expect(played({ a: 0 }, told)).toEqual({ a: 0 });
    expect(played({ a: 0 }, movesOf({ back: [part('a', 300, 9)] }, measured({ a: 10 })))).toEqual({ a: 0 });
    // Measured before it was cut, it is a roll like any other.
    expect(played({ a: 400 }, movesOf({ cut: [part('a', 300, 9)] }, measured({ a: 8 })))).toEqual({ a: 100 });
  });

  it('of a cut put right change only the rolls that nobody measured since', () => {
    const change = { back: [part('a', 300, 9)], cut: [part('b', 320, 9)] };
    expect(played({ a: 100, b: 320 }, movesOf(change, never))).toEqual({ a: 400, b: 0 });
    expect(played({ a: 100, b: 320 }, movesOf(change, measured({ a: 10 })))).toEqual({ a: 100, b: 0 });
    expect(played({ a: 100, b: 0 }, movesOf(change, measured({ b: 10 })))).toEqual({ a: 400, b: 0 });
    // The same roll, for another length: one difference makes up for both.
    const same = movesOf({ back: [part('a', 300, 9)], cut: [part('a', 320, 9)] }, measured({ a: 10 }));
    expect(same.map((m) => [m.kind, m.amount])).toEqual([['back', 300], ['count', 20], ['cut', -320]]);
    expect(movesOf({ back: [part('a', 300, 9)], cut: [part('a', 300, 9)] }, measured({ a: 10 }))).toHaveLength(2);
  });

  it('go by each length: the one cut after the measure goes back for real', () => {
    const back = [part('a', 300, 9), part('a', 60, 11)];
    expect(played({ a: 500 }, movesOf({ back }, measured({ a: 10 })))).toEqual({ a: 560 });
    expect(played({ a: 500 }, movesOf({ back }, measured({ a: 12 })))).toEqual({ a: 500 });
    expect(played({ a: 500 }, movesOf({ back }, never))).toEqual({ a: 860 });
  });
});

describe('a cloth', () => {
  it('is counted once every roll with something left was measured, since the oldest of those measures', () => {
    expect(clothCountedAt([{ leftCm: 100, countedAt: at(8) }, { leftCm: 200, countedAt: at(7) }, { leftCm: 0, countedAt: null }], at(9))).toEqual(at(7));
    expect(clothCountedAt([{ leftCm: 100, countedAt: at(8) }, { leftCm: 200, countedAt: null }], at(9))).toBeNull();
    expect(clothCountedAt([{ leftCm: 0, countedAt: null }], at(9))).toEqual(at(9));
  });
});

describe('a cut that nobody said', () => {
  const cloths = [{ id: 'a', leftCm: 100, countedAt: at(10) }, { id: 'b', leftCm: 100, countedAt: at(8) }, { id: 'sold out', leftCm: 0, countedAt: null }];

  it('is in a count of its cloth made since', () => {
    expect(countsHaveIt('a', at(9), cloths)).toBe(true);
    expect(countsHaveIt('b', at(9), cloths)).toBe(false);
    expect(countsHaveIt('sold out', at(9), cloths)).toBe(false);
    expect(countsHaveIt('unknown', at(9), cloths)).toBe(false);
  });

  it('of an unknown cloth, once every cloth with something left was counted since', () => {
    expect(countsHaveIt(null, at(9), cloths)).toBe(false);
    expect(countsHaveIt(null, at(8), cloths)).toBe(true);
    // With nothing left anywhere, no count can tell.
    expect(countsHaveIt(null, at(8), [{ id: 'sold out', leftCm: 0, countedAt: at(10) }])).toBe(false);
  });
});
