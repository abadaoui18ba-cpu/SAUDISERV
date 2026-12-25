import { describe, expect, it } from 'vitest';
import { orderedSteps, parseSteps, pieceCm, smallestCm, type Need } from './need';

const thobe: Need = { cm: 350, steps: [{ upToMm: 1400, cm: 275 }, { upToMm: 1500, cm: 300 }] };

describe('what a piece takes', () => {
  it('is the first step its length fits in, else the garment’s own figure', () => {
    expect([1200, 1400, 1405, 1500, 1501].map((mm) => pieceCm(thobe, mm))).toEqual([275, 275, 300, 300, 350]);
    expect(pieceCm(thobe, null)).toBe(350);
    expect(pieceCm({ cm: 300, steps: [] }, 1200)).toBe(300);
  });

  it('is unknown while the shop typed nothing', () => {
    expect(pieceCm(null, 1400)).toBeNull();
    expect(pieceCm(undefined, null)).toBeNull();
  });

  it('gives the smallest remnant that is still good for the garment', () => {
    expect(smallestCm(thobe)).toBe(275);
    expect(smallestCm({ cm: 200, steps: [] })).toBe(200);
  });
});

describe('the steps typed', () => {
  it('are put in order', () => {
    expect(orderedSteps(350, [...thobe.steps].reverse())).toEqual(thobe.steps);
    expect(orderedSteps(350, [])).toEqual([]);
  });

  it('are refused when a shorter thobe would take as much, or two are for the same length', () => {
    expect(orderedSteps(300, thobe.steps)).toBeNull();
    expect(orderedSteps(350, [{ upToMm: 1400, cm: 300 }, { upToMm: 1500, cm: 290 }])).toBeNull();
    expect(orderedSteps(350, [{ upToMm: 1400, cm: 275 }, { upToMm: 1400, cm: 300 }])).toBeNull();
  });

  it('are read back from the database only as steps', () => {
    expect(parseSteps(thobe.steps)).toEqual(thobe.steps);
    expect(parseSteps([{ upToMm: 1400 }, null, { upToMm: '1400', cm: 3 }, { upToMm: 1400, cm: -1 }, 4])).toEqual([]);
    expect(parseSteps({})).toEqual([]);
  });
});
