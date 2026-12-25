import { describe, expect, it } from 'vitest';
import { after, makes, makesInOneLot, planCut, planStands, type RollLeft } from './plan';

const roll = (number: number, cm: number, lot: string | null = 'A'): RollLeft => ({ id: `r${number}`, number, lot, cm });
const from = (rolls: RollLeft[], pieces: number, pieceCm: number) => planCut(rolls, pieces, pieceCm).cuts.map((c) => [c.number, c.pieces, c.cm]);

describe('where an order is cut from', () => {
  it('starts with the shortest roll that fits, so that the long ones stay whole', () => {
    expect(from([roll(1, 2250), roll(2, 920), roll(3, 210)], 2, 400)).toEqual([[2, 2, 800]]);
    expect(from([roll(1, 2250), roll(2, 920)], 3, 400)).toEqual([[2, 2, 800], [1, 1, 400]]);
    // Two of the same length: the one that came first.
    expect(from([roll(5, 900), roll(4, 900)], 1, 400)).toEqual([[4, 1, 400]]);
  });

  it('never joins a piece across two rolls', () => {
    // Ten metres in the shop, and only two thobes of three metres.
    const plan = planCut([roll(1, 500), roll(2, 500)], 3, 300);
    expect(plan).toMatchObject({ fits: 2, missing: 1 });
    expect(plan.cuts.map((c) => c.pieces)).toEqual([1, 1]);
  });

  it('takes the whole order from one dye lot, the lot with the least cloth that carries it', () => {
    const rolls = [roll(1, 2250, 'JP-2611'), roll(2, 920, 'JP-2598'), roll(3, 210, 'JP-2598')];
    expect(planCut(rolls, 2, 400)).toMatchObject({ cuts: [{ number: 2, pieces: 2 }], lots: 1, missing: 0 });
    // The small lot makes two; three come from the other, and the small one is left alone.
    expect(planCut(rolls, 3, 400)).toMatchObject({ cuts: [{ number: 1, pieces: 3 }], lots: 1, missing: 0 });
  });

  it('says so when no single lot is enough', () => {
    const plan = planCut([roll(1, 800, 'A'), roll(2, 1250, 'B')], 5, 400);
    expect(plan).toMatchObject({ fits: 5, missing: 0, lots: 2 });
    expect(plan.cuts.map((c) => [c.lot, c.pieces])).toEqual([['A', 2], ['B', 3]]);
  });

  it('counts each roll without a lot as a lot of its own: nobody said that they match', () => {
    const rolls = [roll(1, 900, null), roll(2, 900, null)];
    expect(planCut(rolls, 4, 400).lots).toBe(2);
    expect(makesInOneLot(rolls, 400)).toBe(2);
    expect(makesInOneLot([roll(1, 900), roll(2, 900)], 400)).toBe(4);
    // A lot named like a roll's id isn't mistaken for it.
    expect(planCut([roll(1, 400, null), { ...roll(2, 400), lot: 'r1' }], 2, 400).lots).toBe(2);
  });

  it('gives what there is when there isn’t enough, and nothing when there is none', () => {
    expect(planCut([roll(1, 700)], 3, 300)).toMatchObject({ fits: 2, missing: 1, lots: 1 });
    expect(planCut([], 2, 300)).toEqual({ cuts: [], fits: 0, missing: 2, lots: 0 });
    expect(planCut([roll(1, 299)], 1, 300)).toEqual({ cuts: [], fits: 0, missing: 1, lots: 0 });
  });

  it('is the same to the centimetre: a roll with exactly one piece left gives it', () => {
    expect(planCut([roll(1, 300)], 1, 300)).toMatchObject({ fits: 1, missing: 0 });
  });
});

describe('what the rolls hold', () => {
  it('makes as many as each roll does alone', () => {
    expect(makes([roll(1, 500), roll(2, 500), roll(3, 299)], 300)).toBe(2);
    expect(makes([], 300)).toBe(0);
    expect(makesInOneLot([], 300)).toBe(0);
  });

  it('is less once the order is cut', () => {
    const rolls = [roll(1, 2250), roll(2, 920)];
    expect(after(rolls, planCut(rolls, 3, 400).cuts).map((r) => r.cm)).toEqual([1850, 120]);
  });
});

describe('the plan of the moment', () => {
  it('says where a piece was cut from for two days after its cut', () => {
    const cutAt = new Date('2026-12-20T10:00:00Z');
    expect(planStands(cutAt, new Date('2026-12-20T10:00:05Z'))).toBe(true);
    expect(planStands(cutAt, new Date('2026-12-22T10:00:00Z'))).toBe(true);
    expect(planStands(cutAt, new Date('2026-12-22T10:00:01Z'))).toBe(false);
  });
});
