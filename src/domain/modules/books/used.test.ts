import { describe, expect, it } from 'vitest';
import { balanced } from '../../ledger';
import { notWritten, usedLines, usedSum, type Used } from './used';

const cloth = (amount: number): Used => ({ account: 'cloth', branchId: null, amount });
const goods = (branchId: string, amount: number): Used => ({ account: 'goods', branchId, amount });
const loss = (branchId: string, amount: number): Used => ({ account: 'loss', branchId, amount });
const used = new Map([['2026-09', [cloth(500), goods('olaya', 90)]], ['2026-10', [cloth(700), goods('olaya', 40), goods('malaz', 60), loss('malaz', 15)]], ['2026-11', [cloth(200)]]]);

describe('what is used up and not written', () => {
  it('is each month’s own while none is closed', () => {
    expect(notWritten(used, [], null)).toEqual(used);
  });

  it('is nothing of a closed month that is all written', () => {
    expect(notWritten(used, [cloth(500), goods('olaya', 90)], '2026-10')).toEqual(new Map([['2026-10', used.get('2026-10')], ['2026-11', [cloth(200)]]]));
  });

  it('puts what was told of a closed month since in the first that is open, each in its account and its showroom', () => {
    // September was closed with 480 of cloth and 100 of Olaya's products: 20 more was cut, and one product came back.
    const now = notWritten(used, [cloth(480), goods('olaya', 100)], '2026-10');
    expect(now.get('2026-10')).toEqual([cloth(720), goods('olaya', 30), goods('malaz', 60), loss('malaz', 15)]);
    // Everything up to November is written, but the last cut: December has it alone.
    expect(notWritten(used, [cloth(1_350), goods('olaya', 130), goods('malaz', 60), loss('malaz', 15)], '2026-12')).toEqual(new Map([['2026-12', [cloth(50)]]]));
  });

  it('is taken back when what was written turns out to be less', () => {
    expect(notWritten(new Map(), [goods('olaya', 90)], '2026-10')).toEqual(new Map([['2026-10', [goods('olaya', -90)]]]));
  });

  it('adds up by its account and its showroom', () => {
    const october = used.get('2026-10');
    expect([usedSum(october), usedSum(october, 'goods'), usedSum(october, 'goods', 'malaz'), usedSum(october, undefined, 'malaz'), usedSum(undefined)]).toEqual([815, 100, 60, 75, 0]);
  });

  it('is one entry that adds up to nothing when the month is closed', () => {
    expect(balanced(usedLines(used.get('2026-10') ?? []))).toEqual([cloth(700), goods('olaya', 40), goods('malaz', 60), loss('malaz', 15), { account: 'stock', amount: -815 }]);
    expect(usedLines([])).toEqual([]);
  });
});
