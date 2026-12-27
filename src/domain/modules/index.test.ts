import { describe, expect, it } from 'vitest';
import { EVENT_KINDS, isFor, isModule, MODULES, modulesIn, moduleState, planModules, TAKES, takersOf } from '.';

const day = (n: number) => new Date(Date.UTC(2027, 0, n));
const NOW = day(10);
const shop = { isDemo: false, trialStartsAt: day(1), trialEndsAt: day(8), paidUntil: null };

describe('the modules a plan gives', () => {
  it('gives every one during the free days and in the demo shop', () => {
    expect(planModules({ ...shop, trialEndsAt: day(11) }, [], NOW)).toEqual(MODULES);
    expect(planModules({ ...shop, isDemo: true }, [], NOW)).toEqual(MODULES);
  });

  it('gives those paid for while the paid time runs, with e-invoicing in every plan, and none once locked', () => {
    expect(planModules({ ...shop, paidUntil: day(20) }, ['stock', 'einv'], NOW)).toEqual(['einv', 'stock']);
    expect(planModules({ ...shop, paidUntil: day(20) }, [], NOW)).toEqual(['einv']);
    expect(planModules({ ...shop, paidUntil: day(9) }, ['stock'], NOW)).toEqual([]);
    expect(planModules(shop, ['stock'], NOW)).toEqual([]);
  });

  it('gives those paid for only, when the paid time starts before the free days end', () => {
    expect(planModules({ ...shop, trialEndsAt: day(11), paidUntil: day(40) }, ['books'], NOW)).toEqual(['einv', 'books']);
  });

  it('leaves out names it does not know', () => {
    expect(modulesIn(['toString', 'reach', 'later', 'reach'])).toEqual(['reach']);
    expect(isModule('stock')).toBe(true);
    expect(isModule('constructor')).toBe(false);
  });

  it('works only when it is built, in the plan and switched on', () => {
    for (const built of [true, false]) for (const inPlan of [true, false]) for (const on of [true, false]) expect(moduleState(built, inPlan, on).running).toBe(built && inPlan && on);
  });
});

describe('the events a module takes', () => {
  it('has a taker for each kind, except what happens to an order itself, which none asks for yet', () => {
    expect(EVENT_KINDS.filter((k) => !takersOf(k).length)).toEqual(['order.taken', 'order.cancelled', 'order.handed_over']);
    // People reads the workshop's own timeline for a piece's pay: it needs no word of a stage (decision 452).
    expect(takersOf('piece.stage_done')).toEqual(['stock']);
    expect(takersOf('payment.recorded')).toEqual(['books']);
    expect(takersOf('stock.adjusted')).toEqual(['books']);
  });

  it('keeps what the accounts and e-invoicing need from before they were on, and only theirs', () => {
    expect(MODULES.filter((m) => TAKES[m].waits)).toEqual(['einv', 'books']);
    expect(isFor('books', { kind: 'payment.recorded', at: day(1) }, [{ onAt: day(5), offAt: null }])).toBe(true);
    expect(isFor('books', { kind: 'order.taken', at: day(6) }, [{ onAt: day(5), offAt: null }])).toBe(false);
  });

  it('gives the others what happened while they were on: the first moment is in, the last is out', () => {
    const periods = [{ onAt: day(2), offAt: day(4) }, { onAt: day(6), offAt: null }];
    const taken = [1, 2, 3, 4, 5, 6, 7].filter((n) => isFor('stock', { kind: 'piece.stage_done', at: day(n) }, periods));
    expect(taken).toEqual([2, 3, 6, 7]);
  });
});
