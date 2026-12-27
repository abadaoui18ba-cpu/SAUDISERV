import { describe, expect, it } from 'vitest';
import { GROUPS, inGroup, isGroup, winterStart, type Facts } from './groups';

const TODAY = '2026-12-26';
const facts = (more: Partial<Facts> = {}): Facts => ({ company: false, lastOrder: null, open: 0, yearPieces: 0, beforeEid: false, winterBefore: false, winterNow: false, kidMeasured: null, ...more });
const groupsOf = (more: Partial<Facts>) => GROUPS.filter((g) => g !== 'all' && inGroup(g, facts(more), TODAY));

describe('the groups of customers', () => {
  it('has everybody in one of them, and nobody new in the others', () => {
    expect(inGroup('all', facts(), TODAY)).toBe(true);
    expect(groupsOf({})).toEqual([]);
    expect(isGroup('eid')).toBe(true);
    expect(isGroup('rich')).toBe(false);
  });

  it('finds those who ordered before the last Eid and not since', () => {
    expect(groupsOf({ beforeEid: true, lastOrder: '2026-10-01' })).toEqual(['eid']);
    // An order in the last two months, or one still in the shop: they are served.
    expect(groupsOf({ beforeEid: true, lastOrder: '2026-11-20' })).toEqual([]);
    expect(groupsOf({ beforeEid: true, lastOrder: '2026-10-01', open: 1 })).toEqual([]);
  });

  it('finds the boys whose measurements are out of date, by the rule that stops their order', () => {
    // 180 days before 26 December is 29 June.
    expect(groupsOf({ kidMeasured: '2026-06-28' })).toEqual(['kids']);
    expect(groupsOf({ kidMeasured: '2026-06-29' })).toEqual([]);
  });

  it('finds those gone quiet, the winter’s cloth, and the best', () => {
    expect(groupsOf({ lastOrder: '2026-06-28' })).toEqual(['away']);
    expect(groupsOf({ lastOrder: '2026-06-29' })).toEqual([]);
    expect(groupsOf({ lastOrder: '2026-06-01', open: 1 })).toEqual([]);
    expect(groupsOf({ lastOrder: '2026-12-01', winterBefore: true })).toEqual(['winter']);
    expect(groupsOf({ lastOrder: '2026-12-01', winterBefore: true, winterNow: true })).toEqual([]);
    expect(groupsOf({ lastOrder: '2026-12-01', yearPieces: 8 })).toEqual([]);
    expect(groupsOf({ lastOrder: '2026-12-01', yearPieces: 9 })).toEqual(['best']);
  });

  it('leaves a company out of all but everybody', () => {
    const company = facts({ company: true, lastOrder: '2026-01-01', yearPieces: 400, beforeEid: true, winterBefore: true });
    expect(GROUPS.filter((g) => inGroup(g, company, TODAY))).toEqual(['all']);
  });

  it('starts the winter in October', () => {
    expect(winterStart('2026-12-26')).toBe('2026-10-01');
    expect(winterStart('2026-10-01')).toBe('2026-10-01');
    expect(winterStart('2026-09-30')).toBe('2025-10-01');
    expect(winterStart('2027-02-01')).toBe('2026-10-01');
  });
});
