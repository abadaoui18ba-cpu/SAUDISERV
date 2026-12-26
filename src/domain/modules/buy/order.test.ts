import { describe, expect, it } from 'vitest';
import { purchaseNumber } from '../../order';
import {
  costOf, gapOf, holdsSeveral, isComplete, isLate, keptOf, parseCount, shares, shortageOf, standing, stateOf, toCome, totalsOf, unitsFor, valueOf, type GoodsLine, type GoodsMove, type GoodsOrder,
} from './order';

const cloth: GoodsLine = { id: 'cloth', count: 4, content: 2_500, price: 40_000 };
const buttons: GoodsLine = { id: 'buttons', count: 3, content: 144_000, price: 3_600 };
const move = (m: Partial<GoodsMove>): GoodsMove => ({ lineId: 'cloth', receiptId: 'r1', kind: 'in', count: 1, content: 2_500, roll: null, reason: null, amount: null, ...m });
const rolls = (...numbers: number[]) => numbers.map((roll) => move({ roll }));
const order = (moves: GoodsMove[], more: Partial<GoodsOrder> = {}): GoodsOrder => ({ lines: [cloth, buttons], moves, vatPercent: 15, cutShort: false, ...more });
const first = new Set(['r1']);

describe('a purchase order', () => {
  it('is numbered, counted and added up', () => {
    expect(purchaseNumber(12)).toBe('PO-12');
    expect(parseCount(' ٤ ')).toBe(4);
    expect([parseCount('2.5'), parseCount(''), parseCount('-1'), parseCount('9999999')]).toEqual([null, null, null, null]);
    expect(totalsOf([cloth, buttons], 15)).toEqual({ net: 170_800, vat: 25_620, total: 196_420, unpriced: 0 });
    // A supplier without a VAT number adds none, and a price nobody knows yet isn't counted as nothing.
    expect(totalsOf([cloth, { count: 2, price: null }], 0)).toEqual({ net: 160_000, vat: 0, total: 160_000, unpriced: 1 });
  });

  it('is bought by what its things are sold by', () => {
    expect(unitsFor('cloth', null)).toEqual(['roll']);
    expect(unitsFor('supply', 'piece')).toEqual(['piece', 'pack']);
    expect(unitsFor('supply', 'metre')).toEqual(['metre', 'roll', 'pack']);
    expect(unitsFor('other', null)).toHaveLength(5);
    expect([holdsSeveral('cloth', 'roll', null), holdsSeveral('supply', 'piece', 'piece'), holdsSeveral('supply', 'pack', 'piece'), holdsSeveral('other', 'pack', null)]).toEqual([true, false, true, false]);
  });

  it('says where it stands', () => {
    const o = { sent: false, done: false, cancelled: false };
    expect(stateOf(o, false)).toBe('draft');
    expect(stateOf({ ...o, sent: true }, false)).toBe('sent');
    // Bought by the owner in person: nothing was sent, and the goods are here.
    expect(stateOf(o, true)).toBe('part');
    expect(stateOf({ ...o, done: true }, true)).toBe('done');
    expect(stateOf({ ...o, sent: true, cancelled: true }, false)).toBe('cancelled');
    expect([isLate('sent', '2026-12-01', '2026-12-02'), isLate('sent', '2026-12-02', '2026-12-02'), isLate('draft', '2026-12-01', '2026-12-02'), isLate('done', '2026-12-01', '2026-12-02')]).toEqual([true, false, false, false]);
  });
});

describe('what comes of it', () => {
  it('counts what is still to come, line by line', () => {
    const moves = [...rolls(11, 12), move({ lineId: 'buttons', count: 3, content: null })];
    expect(toCome(cloth, moves)).toBe(2);
    expect(toCome(buttons, moves)).toBe(0);
    expect(isComplete([cloth, buttons], moves)).toBe(false);
    expect(isComplete([cloth, buttons], [...moves, ...rolls(13, 14, 15)])).toBe(true);
    expect(toCome(cloth, [...moves, ...rolls(13, 14, 15)])).toBe(0);
  });

  it('waits for another roll in place of one, and not for one given back', () => {
    const all = rolls(11, 12, 13, 14);
    const swapped = [...all, move({ kind: 'swap', count: -1, roll: 12, reason: 'flaw' })];
    const back = [...all, move({ kind: 'back', count: -1, roll: 12, reason: 'colour' })];
    expect([toCome(cloth, swapped), toCome(cloth, back)]).toEqual([1, 0]);
    expect([keptOf(cloth, swapped), keptOf(cloth, back), keptOf(cloth, all)]).toEqual([3, 3, 4]);
  });

  it('leaves out what was recorded by mistake, with the row that takes it back', () => {
    const rows = [
      { id: 'a', correctsId: null, ...move({ roll: 11 }) }, { id: 'b', correctsId: null, ...move({ roll: 12 }) }, { id: 'c', correctsId: 'b', ...move({ roll: 12, count: -1 }) },
      { id: 'd', correctsId: null, ...move({ kind: 'back', roll: 11, count: -1, reason: 'flaw' }) }, { id: 'e', correctsId: 'd', ...move({ kind: 'back', roll: 11, count: 1, reason: 'flaw' }) },
    ];
    expect(standing(rows).map((m) => m.id)).toEqual(['a']);
    expect([toCome(cloth, standing(rows)), keptOf(cloth, standing(rows))]).toEqual([3, 1]);
  });
});

describe('what an invoice should come to', () => {
  it('is the goods of its deliveries at the order’s prices, with VAT', () => {
    const moves = [...rolls(11, 12), ...rolls(13).map((m) => ({ ...m, receiptId: 'r2' })), move({ lineId: 'buttons', count: 3, content: null })];
    expect(valueOf(order(moves), first)).toEqual({ total: 104_420, off: 0, unpriced: false });
    expect(valueOf(order(moves), new Set(['r1', 'r2'])).total).toBe(150_420);
    expect(gapOf(104_420, valueOf(order(moves), first))).toBeNull();
    expect(gapOf(104_499, valueOf(order(moves), first))).toBeNull();
    expect(gapOf(106_420, valueOf(order(moves), first))).toBe(2_000);
    expect(gapOf(100_000, valueOf(order(moves), first))).toBe(-4_420);
  });

  it('is less by what went back, by the part of a roll that was left, and by what was agreed', () => {
    const came = rolls(11, 12);
    expect(valueOf(order([...came, move({ kind: 'back', count: -1, roll: 12, content: 2_500, reason: 'colour' })]), first)).toEqual({ total: 46_000, off: 46_000, unpriced: false });
    // Ten of its 25 metres were cut before the flaw was found: the other fifteen went back.
    expect(valueOf(order([...came, move({ kind: 'back', count: -1, roll: 12, content: 1_500, reason: 'flaw' })]), first)).toEqual({ total: 64_400, off: 27_600, unpriced: false });
    expect(valueOf(order([...came, move({ kind: 'less', count: 0, roll: 12, content: null, reason: 'flaw', amount: 5_000 })]), first)).toEqual({ total: 87_000, off: 5_000, unpriced: false });
  });

  it('stands while another roll is on its way, and falls when it never comes', () => {
    const moves = [...rolls(11, 12, 13, 14), move({ kind: 'swap', count: -1, roll: 12, reason: 'flaw' })];
    expect(valueOf(order(moves), first).total).toBe(184_000);
    expect(valueOf(order(moves, { cutShort: true }), first)).toEqual({ total: 138_000, off: 46_000, unpriced: false });
    // The one in its place came with the second delivery: the order ended short of something else.
    expect(valueOf(order([...moves, move({ roll: 15, receiptId: 'r2' })], { cutShort: true }), first).total).toBe(184_000);
  });

  it('isn’t compared while a price is unknown', () => {
    const value = valueOf(order(rolls(11), { lines: [{ ...cloth, price: null }] }), first);
    expect(value.unpriced).toBe(true);
    expect(gapOf(50_000, value)).toBeNull();
  });
});

describe('rolls shorter than they were ordered', () => {
  const short = [move({ roll: 11, content: 2_350 }), move({ roll: 12, content: 2_450 }), move({ roll: 13, content: 2_520 })];

  it('are said with what the missing length costs', () => {
    expect(shortageOf(cloth, short, 15)).toEqual({ cm: 180, worth: 3_312 });
    expect(shortageOf({ ...cloth, price: null }, short, 15)).toEqual({ cm: 180, worth: null });
    expect(shortageOf(cloth, rolls(11, 12), 15)).toBeNull();
    expect(shortageOf({ ...cloth, content: null }, short, 15)).toBeNull();
    // Half a metre in all is how a roll is measured, not a shortage.
    expect(shortageOf(cloth, [move({ roll: 11, content: 2_450 })], 15)).toBeNull();
  });

  it('aren’t said again once they went back, or something was agreed', () => {
    expect(shortageOf(cloth, [...short, move({ kind: 'back', count: -1, roll: 11, content: 2_350, reason: 'short' })], 15)).toBeNull();
    expect(shortageOf(cloth, [...short, move({ kind: 'less', count: 0, roll: 11, content: null, reason: 'short', amount: 3_000 })], 15)).toBeNull();
    expect(shortageOf(cloth, [...short, move({ kind: 'less', count: 0, content: null, reason: 'short', amount: 3_000 })], 15)).toBeNull();
    // A reduction for a flaw says nothing about its length.
    expect(shortageOf(cloth, [...short, move({ kind: 'less', count: 0, roll: 11, content: null, reason: 'flaw', amount: 3_000 })], 15)?.cm).toBe(180);
  });
});

it('costs the shop the VAT too when it can’t take it off its own', () => {
  expect([costOf(40_000, 15, true), costOf(40_000, 15, false), costOf(40_000, 0, false), costOf(null, 15, true)]).toEqual([40_000, 46_000, 40_000, null]);
  // Kept for 57.50 less, VAT included: 50.00 of it is the cloth's.
  expect([costOf(40_000, 15, true, 5_750), costOf(40_000, 15, false, 5_750), costOf(1_000, 0, false, 5_750)]).toEqual([35_000, 40_250, 0]);
});

it('shares an amount to the halala', () => {
  expect([shares(100, [1, 1, 1]), shares(5_000, [1, 1]), shares(1, [1, 1])]).toEqual([[34, 33, 33], [2_500, 2_500], [1, 0]]);
  expect([shares(50_000, [5, 45]), shares(100, [2, 1]), shares(7, [3])]).toEqual([[5_000, 45_000], [67, 33], [7]]);
});
