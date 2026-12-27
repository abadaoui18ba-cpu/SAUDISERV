import { describe, expect, it } from 'vitest';
import {
  byPrice,
  checkPack,
  chooseNumbers,
  extraField,
  extrasIn,
  isFlexible,
  itemsOver,
  leftOut,
  limitsFor,
  limitsInForce,
  limitsWith,
  NO_LIMITS,
  packFits,
  packPrice,
  packYearSaving,
  PACK_FIELDS,
  roomFor,
  sellsExtra,
  shopPrice,
  startingPack,
  type Pack,
  type PackCounts,
  type PackField,
} from './packs';
import { TRIAL_DAYS, type ShopPlan } from './subscription';

const NOW = new Date('2026-12-21T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** A plan made in the console; its numbers and prices as asked. */
const pack = (over: Partial<Pack> = {}): Pack => ({
  id: 'p',
  nameAr: 'الاحترافية',
  nameEn: 'Pro',
  lineAr: null,
  lineEn: null,
  prices: { month: 19_900, year: 199_000 },
  limits: { pointsOfSale: 1, workshops: 1, team: 10, tablets: 2 },
  extras: { pointsOfSale: { month: null, year: null }, workshops: { month: null, year: null } },
  shown: true,
  retired: false,
  modules: [],
  ...over,
});

/** "One workshop, several points of sale": 1 of each included, each extra point of sale 49 SAR a month or 490 a year. */
const flexible = pack({ extras: { pointsOfSale: { month: 4_900, year: 49_000 }, workshops: { month: null, year: null } } });

const counts = (over: Partial<PackCounts> = {}): PackCounts => ({ pointsOfSale: 1, workshops: 0, team: 3, tablets: 1, ...over });

describe('a flexible plan', () => {
  it('sells more of an item when it has a number and an extra’s price', () => {
    expect(sellsExtra(flexible, 'pointsOfSale')).toBe(true);
    expect(sellsExtra(flexible, 'workshops')).toBe(false);
    expect(isFlexible(flexible)).toBe(true);
    expect(isFlexible(pack())).toBe(false);
    // No limit: nothing extra to sell.
    expect(sellsExtra(pack({ limits: { ...NO_LIMITS }, extras: flexible.extras }), 'pointsOfSale')).toBe(false);
  });

  it('gives the numbers chosen, never fewer than it includes, and only for what it sells more of', () => {
    expect(limitsWith(flexible, { pointsOfSale: 3, workshops: 4 })).toEqual({ pointsOfSale: 3, workshops: 1, team: 10, tablets: 2 });
    expect(limitsWith(flexible, { pointsOfSale: 0 })).toEqual(flexible.limits);
    expect(limitsWith(flexible, { pointsOfSale: 5000 }).pointsOfSale).toBe(1000);
    expect(extrasIn(flexible, limitsWith(flexible, { pointsOfSale: 3 }))).toEqual({ pointsOfSale: 2, workshops: 0 });
  });

  it('costs its price and its extras, for a month or a year', () => {
    const three = limitsWith(flexible, { pointsOfSale: 3 });
    expect(packPrice(flexible, 'month')).toBe(19_900);
    expect(packPrice(flexible, 'month', three)).toBe(19_900 + 2 * 4_900);
    expect(packPrice(flexible, 'year', three)).toBe(199_000 + 2 * 49_000);
    // A year saves against twelve months, extras included.
    expect(packYearSaving(flexible, three)).toBe((19_900 + 9_800) * 12 - (199_000 + 98_000));
  });

  it('is on request for a period whose price, or an extra’s it needs, wasn’t typed', () => {
    const noYear = pack({ prices: { month: 19_900, year: null } });
    expect(packPrice(noYear, 'year')).toBeNull();
    expect(packYearSaving(noYear)).toBeNull();
    const monthExtrasOnly = pack({ extras: { pointsOfSale: { month: 4_900, year: null }, workshops: { month: null, year: null } } });
    const two = limitsWith(monthExtrasOnly, { pointsOfSale: 2 });
    expect(packPrice(monthExtrasOnly, 'month', two)).toBe(24_800);
    expect(packPrice(monthExtrasOnly, 'year', two)).toBeNull();
    // Without an extra, the year has its price.
    expect(packPrice(monthExtrasOnly, 'year')).toBe(199_000);
  });

  it('starts from what the shop has open, and fits it whatever it has, unlike a plan with a limit', () => {
    const shop = counts({ pointsOfSale: 4 });
    expect(limitsFor(flexible, shop)).toEqual({ pointsOfSale: 4, workshops: 1, team: 10, tablets: 2 });
    expect(packFits(flexible, shop)).toBe(true);
    expect(packFits(pack(), shop)).toBe(false);
    expect(itemsOver(pack().limits, counts({ pointsOfSale: 4, team: 12 }))).toEqual(['pointsOfSale', 'team']);
    expect(itemsOver(NO_LIMITS, counts({ pointsOfSale: 400 }))).toEqual([]);
  });
});

describe('the numbers Khayt’s admin chooses', () => {
  it('are whole numbers from what the plan includes, Arabic digits too', () => {
    expect(chooseNumbers(flexible, { pointsOfSale: '٣' })).toEqual({ ok: true, limits: { pointsOfSale: 3, workshops: 1, team: 10, tablets: 2 } });
    expect(chooseNumbers(flexible, { pointsOfSale: '0' })).toEqual({ ok: false, problems: { pointsOfSale: { min: 1 } } });
    expect(chooseNumbers(flexible, { pointsOfSale: '2.5' })).toEqual({ ok: false, problems: { pointsOfSale: { min: 1 } } });
    expect(chooseNumbers(flexible, {})).toEqual({ ok: false, problems: { pointsOfSale: { min: 1 } } });
  });

  it('leave a plan that sells no extra as it is, whatever is sent', () => {
    expect(chooseNumbers(pack(), { pointsOfSale: '9', workshops: 'x' })).toEqual({ ok: true, limits: pack().limits });
  });
});

describe('the limits in force', () => {
  const plan = (over: Partial<ShopPlan> = {}): ShopPlan => ({ isDemo: false, trialStartsAt: at(-DAY), trialEndsAt: at((TRIAL_DAYS - 1) * DAY), paidUntil: null, ...over });

  it('are the numbers paid for while the paid time runs', () => {
    const limits = pack().limits;
    expect(limitsInForce(plan({ paidUntil: at(30 * DAY) }), limits, NOW)).toEqual(limits);
    // Paid during the free days: the plan holds from then on.
    expect(limitsInForce(plan({ trialEndsAt: at(DAY), paidUntil: at(31 * DAY) }), limits, NOW)).toEqual(limits);
  });

  it('are none during the free days, for the demo shop, or once locked', () => {
    expect(limitsInForce(plan(), pack().limits, NOW)).toBeNull();
    expect(limitsInForce(plan({ isDemo: true, paidUntil: at(30 * DAY) }), pack().limits, NOW)).toBeNull();
    expect(limitsInForce(plan({ trialEndsAt: at(-DAY), paidUntil: at(-1) }), pack().limits, NOW)).toBeNull();
  });

  it('leave room for one more up to a number, and always without one', () => {
    const limits = pack().limits;
    expect(roomFor(limits, 'pointsOfSale', 0)).toBe(true);
    expect(roomFor(limits, 'pointsOfSale', 1)).toBe(false);
    expect(roomFor(limits, 'tablets', 1)).toBe(true);
    expect(roomFor(limits, 'tablets', 2)).toBe(false);
    expect(roomFor({ ...limits, team: null }, 'team', 500)).toBe(true);
    expect(roomFor(null, 'pointsOfSale', 99)).toBe(true);
  });
});

describe('the plans’ order', () => {
  it('is by a month’s price, then a year’s, with those on request last', () => {
    const basic = pack({ nameAr: 'الأساسية', prices: { month: 9_900, year: 99_000 } });
    const pro = pack({ nameAr: 'الاحترافية', prices: { month: 19_900, year: 199_000 } });
    const yearly = pack({ nameAr: 'السنوية', prices: { month: null, year: 150_000 } });
    const enterprise = pack({ nameAr: 'المؤسسات', prices: { month: null, year: null } });
    expect([enterprise, pro, yearly, basic].sort(byPrice).map((p) => p.nameAr)).toEqual(['الأساسية', 'الاحترافية', 'السنوية', 'المؤسسات']);
  });
});

describe('the console’s plan form', () => {
  const empty = Object.fromEntries(PACK_FIELDS.map((f) => [f, ''])) as Record<PackField, string>;

  it('needs an Arabic name; empty numbers are no limit and empty prices on request', () => {
    expect(checkPack(empty, true)).toEqual({ ok: false, problems: { nameAr: { problem: 'empty' } } });
    expect(checkPack({ ...empty, nameAr: '  المؤسسات  ' }, false)).toEqual({
      ok: true,
      pack: {
        nameAr: 'المؤسسات',
        nameEn: null,
        lineAr: null,
        lineEn: null,
        prices: { month: null, year: null },
        limits: NO_LIMITS,
        extras: { pointsOfSale: { month: null, year: null }, workshops: { month: null, year: null } },
        modules: [],
        shown: false,
      },
    });
  });

  it('reads a flexible plan typed with Arabic digits', () => {
    const typed = {
      ...empty,
      nameAr: 'الاحترافية',
      nameEn: 'Pro',
      lineAr: 'ورشة واحدة وأكثر من نقطة بيع',
      monthPrice: '١٩٩',
      yearPrice: '1990',
      pointsOfSale: '١',
      workshops: '1',
      team: '10',
      tablets: '0',
      [extraField('pointsOfSale', 'month')]: '49',
      [extraField('pointsOfSale', 'year')]: '490',
    };
    const checked = checkPack(typed, true, ['stock', 'nothing of Khayt’s']);
    expect(checked).toEqual({
      ok: true,
      pack: {
        nameAr: 'الاحترافية',
        nameEn: 'Pro',
        lineAr: 'ورشة واحدة وأكثر من نقطة بيع',
        lineEn: null,
        prices: { month: 19_900, year: 199_000 },
        limits: { pointsOfSale: 1, workshops: 1, team: 10, tablets: 0 },
        extras: { pointsOfSale: { month: 4_900, year: 49_000 }, workshops: { month: null, year: null } },
        modules: ['stock'],
        shown: true,
      },
    });
  });

  it('refuses what is typed wrong, each on its field', () => {
    const checked = checkPack(
      {
        ...empty,
        nameAr: 'ب'.repeat(41),
        monthPrice: '0',
        yearPrice: 'free',
        pointsOfSale: '0',
        team: '1001',
        tablets: '-1',
        extraWorkshopsMonth: '30',
      },
      true,
    );
    expect(checked).toEqual({
      ok: false,
      problems: {
        nameAr: { problem: 'tooLong', max: 40 },
        monthPrice: { problem: 'price' },
        yearPrice: { problem: 'price' },
        pointsOfSale: { problem: 'number', min: 1, max: 1000 },
        team: { problem: 'number', min: 1, max: 1000 },
        tablets: { problem: 'number', min: 0, max: 1000 },
        // An extra workshop's price with no number of workshops: there is nothing to sell more of.
        extraWorkshopsMonth: { problem: 'extraWithoutNumber' },
      },
    });
  });
});

describe('the owner’s subscription page', () => {
  it('prices a plan for the shop as it is: its open points of sale as extras, and what a year saves', () => {
    const price = shopPrice(flexible, counts({ pointsOfSale: 3 }));
    expect(price.limits.pointsOfSale).toBe(3);
    expect(price.extras).toEqual({ pointsOfSale: 2, workshops: 0 });
    expect(price.month).toBe(19_900 + 2 * 4_900);
    expect(price.year).toBe(199_000 + 2 * 49_000);
    expect(price.saving).toBe((19_900 + 2 * 4_900) * 12 - (199_000 + 2 * 49_000));
  });

  it('starts on the plan chosen, else the shop’s own, else the first that fits; never on one that doesn’t fit', () => {
    const small = pack({ id: 'small', limits: { pointsOfSale: 1, workshops: 0, team: 3, tablets: 0 } });
    const pro = pack({ id: 'pro' });
    const big = pack({ id: 'big', limits: NO_LIMITS });
    const shop = counts({ pointsOfSale: 1, workshops: 1, team: 5 });
    expect(startingPack([small, pro, big], shop, 'big', 'pro')?.id).toBe('big');
    expect(startingPack([small, pro, big], shop, null, 'pro')?.id).toBe('pro');
    expect(startingPack([small, pro, big], shop, 'small', null)?.id).toBe('pro');
    expect(startingPack([small, pro, big], shop, 'gone', 'small')?.id).toBe('pro');
    expect(startingPack([small], shop, null, null)).toBeNull();
  });

  it('starts on the first that gives the sections the shop uses, when nobody chose', () => {
    const pro = pack({ id: 'pro' });
    const stock = pack({ id: 'stock', modules: ['stock'] });
    const shop = counts({ pointsOfSale: 1, team: 2 });
    // E-invoicing is in every plan: a plan never leaves it out.
    expect(leftOut(pro, ['einv', 'stock'])).toEqual(['stock']);
    expect(leftOut(stock, ['einv', 'stock'])).toEqual([]);
    expect(startingPack([pro, stock], shop, null, null, ['einv'])?.id).toBe('pro');
    expect(startingPack([pro, stock], shop, null, null, ['stock'])?.id).toBe('stock');
    expect(startingPack([pro, stock], shop, 'pro', null, ['stock'])?.id).toBe('pro');
    expect(startingPack([pro, stock], shop, null, 'pro', ['stock'])?.id).toBe('pro');
    expect(startingPack([pro], shop, null, null, ['stock'])?.id).toBe('pro');
  });
});
