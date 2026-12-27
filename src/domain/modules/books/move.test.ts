import { describe, expect, it } from 'vitest';
import { moveLines, readBox, readMove, rightLines, type MoveInput } from './move';

const TODAY = '2026-12-26';
const read = (over: Partial<MoveInput> = {}) => readMove({ kind: 'deposit', amount: '2,000', box: 'drawer:b1', day: '2026-12-20', ...over }, TODAY);

describe('money that changes places', () => {
  it('is read, from a drawer on the day it is recorded', () => {
    expect(read()).toEqual({ problems: {}, data: { kind: 'deposit', amount: 200_000, box: { account: 'cash', drawerId: 'b1' }, day: TODAY } });
    expect(read({ box: 'cash' }).data.day).toBe('2026-12-20');
  });

  it('goes to the bank from where cash is, and from the bank to the cash outside the drawers', () => {
    expect(read({ box: 'bank' }).problems).toEqual({ box: 'required' });
    expect(read({ kind: 'withdraw', box: 'whatever' }).data.box).toEqual({ account: 'cash', drawerId: null });
  });

  it('says what is wrong', () => {
    expect(read({ kind: 'steal', amount: '0', box: '', day: '' }).problems).toEqual({ kind: 'required', amount: 'invalid', box: 'required', day: 'required' });
    expect(read({ kind: 'took', box: 'bank', day: '2027-01-01' }).problems).toEqual({ day: 'future' });
    expect(readBox('drawer:')).toBeNull();
  });

  it('is never a cost or a sale', () => {
    expect(moveLines(read().data)).toEqual([{ account: 'bank', amount: 200_000 }, { account: 'cash', amount: -200_000, branchId: 'b1' }]);
    expect(moveLines(read({ kind: 'withdraw' }).data).map((l) => [l.account, l.amount])).toEqual([['cash', 200_000], ['bank', -200_000]]);
    expect(moveLines(read({ kind: 'took', box: 'bank' }).data).map((l) => [l.account, l.amount])).toEqual([['owner', 200_000], ['bank', -200_000]]);
    expect(moveLines(read({ kind: 'gave' }).data).map((l) => [l.account, l.amount])).toEqual([['cash', 200_000], ['owner', -200_000]]);
  });
});

describe('what the bank really holds', () => {
  it('writes the difference, and whose it is', () => {
    expect(rightLines('bank', 50_000, 80_000, 'owner')).toEqual([{ account: 'bank', amount: 30_000 }, { account: 'owner', amount: -30_000 }]);
    // Less than was recorded: the cards' fees, which are a cost.
    expect(rightLines('bank', 50_000, 48_500, 'fees')).toEqual([{ account: 'bank', amount: -1_500 }, { account: 'fees', amount: 1_500 }]);
    expect(rightLines('cash', 1_000, 0, 'unknown')[1]).toEqual({ account: 'till', amount: 1_000 });
  });
});
