import { expect, it } from 'vitest';
import { needOf, type Wanted } from './need';

const cloth: Wanted = { free: 3_000, short: 0, min: 5_000, always: false, pack: 2_500 };

it('refills to twice the minimum, by the whole roll', () => {
  expect(needOf(cloth, 0)).toEqual({ reason: 'low', have: 3_000, missing: 0, quantity: 7_000, packs: 3 });
  expect(needOf({ ...cloth, free: 5_000 }, 0)).toBeNull();
  expect(needOf({ ...cloth, min: null }, 0)).toBeNull();
  // A minimum of nothing asks for nothing.
  expect(needOf({ ...cloth, free: 0, min: 0 }, 0)).toBeNull();
});

it('counts what is on its way', () => {
  expect(needOf(cloth, 2_500)).toBeNull();
  expect(needOf(cloth, 1_000)).toEqual({ reason: 'low', have: 4_000, missing: 0, quantity: 6_000, packs: 3 });
});

it('covers the orders that nothing is left for, with or without a minimum', () => {
  expect(needOf({ ...cloth, free: 100, short: 1_300, min: null }, 0)).toEqual({ reason: 'short', have: -1_200, missing: 1_300, quantity: 1_300, packs: 1 });
  expect(needOf({ ...cloth, free: 100, short: 1_300 }, 0)).toEqual({ reason: 'short', have: -1_200, missing: 1_300, quantity: 11_200, packs: 5 });
  expect(needOf({ ...cloth, free: 100, short: 1_300, min: null }, 2_500)).toBeNull();
  expect(needOf({ ...cloth, free: 100, short: 1_300 }, 2_500)).toEqual({ reason: 'low', have: 1_300, missing: 0, quantity: 8_700, packs: 4 });
});

it('says when there is enough, but no roll is long enough for a piece an order waits for', () => {
  // 21 m left in seven rolls of 3 m, and an order of three thobes that must come from one roll.
  expect(needOf({ ...cloth, free: 2_100, short: 1_050, min: null }, 0)).toEqual({ reason: 'rolls', have: 1_050, missing: 1_050, quantity: 1_050, packs: 1 });
  expect(needOf({ ...cloth, free: 2_100, short: 1_050, min: null }, 1_050)).toBeNull();
});

it('says when buttons run out, though nobody typed a minimum', () => {
  const buttons: Wanted = { free: 0, short: 0, min: null, always: true, pack: 144_000 };
  expect(needOf(buttons, 0)).toEqual({ reason: 'none', have: 0, missing: 0, quantity: null, packs: 1 });
  expect(needOf(buttons, 144_000)).toBeNull();
  expect(needOf({ ...buttons, free: 12_000 }, 0)).toBeNull();
});

it('leaves the number of rolls out when nobody said what one holds', () => {
  expect(needOf({ ...cloth, pack: null }, 0)).toEqual({ reason: 'low', have: 3_000, missing: 0, quantity: 7_000, packs: null });
});
