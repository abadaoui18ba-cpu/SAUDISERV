/**
 * Khayt's plans (decisions 312 to 320; "packs", as the owner called them): what a plan covers and
 * costs, a flexible plan's extras, the console's plan form, and what a shop may still add while
 * its paid time runs. Pure rules: src/server/subscription.ts, src/server/admin/subscription.ts and
 * the branch, team and tablet services apply them.
 */
import { EVERY_PLAN, modulesIn, type ModuleName } from './modules';
import { toLatinDigits } from './phone';
import { PERIODS, planPriceOf, shopAccess, type Period, type ShopPlan } from './subscription';

/** What a plan covers, in the order the pages list it. */
export const PACK_ITEMS = ['pointsOfSale', 'workshops', 'team', 'tablets'] as const;
export type PackItem = (typeof PACK_ITEMS)[number];

/** What a flexible plan can sell more of (decision 313): points of sale and workshops. */
export const EXTRA_ITEMS = ['pointsOfSale', 'workshops'] as const;
export type ExtraItem = (typeof EXTRA_ITEMS)[number];

export function isExtraItem(item: PackItem): item is ExtraItem {
  return (EXTRA_ITEMS as readonly string[]).includes(item);
}

/** The least a plan may give of each: a point of sale and a person (the owner); workshops and tablets may be none. */
export const ITEM_MIN: Record<PackItem, number> = { pointsOfSale: 1, workshops: 0, team: 1, tablets: 0 };
/** The most any number may be. */
export const ITEM_MAX = 1000;
export const PACK_NAME_MAX = 40;
export const PACK_LINE_MAX = 120;

/** A number for each item: null is no limit. */
export type PackLimits = Record<PackItem, number | null>;
/** How many of each a shop has open. */
export type PackCounts = Record<PackItem, number>;
/** A price for each period, in halalas; null is "on request". */
export type PeriodPrices = Record<Period, number | null>;

export const NO_LIMITS: PackLimits = { pointsOfSale: null, workshops: null, team: null, tablets: null };

/** A plan as Khayt's team made it. */
export interface Pack {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** Whom it is for, in a line */
  lineAr: string | null;
  lineEn: string | null;
  prices: PeriodPrices;
  /** What it includes */
  limits: PackLimits;
  /** The price of each extra point of sale and workshop; both empty: none sold */
  extras: Record<ExtraItem, PeriodPrices>;
  /** The sections it gives beside those of every plan (src/domain/modules, decision 420) */
  modules: readonly ModuleName[];
  /** On the shops' subscription page; otherwise for Khayt's team to give */
  shown: boolean;
  /** No longer shown nor given (decision 314) */
  retired: boolean;
}

/* ------------------------------------------------------------------ Prices and numbers */

/** Whether a plan sells more of an item than it includes: it has a number and an extra's price. */
export function sellsExtra(pack: Pick<Pack, 'limits' | 'extras'>, item: ExtraItem): boolean {
  const extra = pack.extras[item];
  return pack.limits[item] !== null && (extra.month !== null || extra.year !== null);
}

/** Whether a plan sells any extra: a flexible plan. */
export function isFlexible(pack: Pick<Pack, 'limits' | 'extras'>): boolean {
  return EXTRA_ITEMS.some((item) => sellsExtra(pack, item));
}

/**
 * The numbers a shop gets from a plan: what it includes, and for each item it sells more of, the
 * number chosen (never fewer than included, never more than ITEM_MAX).
 */
export function limitsWith(pack: Pick<Pack, 'limits' | 'extras'>, chosen: Partial<Record<ExtraItem, number>> = {}): PackLimits {
  const limits = { ...pack.limits };
  for (const item of EXTRA_ITEMS) {
    const included = pack.limits[item];
    const wanted = chosen[item];
    if (included !== null && wanted !== undefined && sellsExtra(pack, item)) limits[item] = Math.min(ITEM_MAX, Math.max(included, Math.floor(wanted)));
  }
  return limits;
}

/** How many extras those numbers are, item by item. */
export function extrasIn(pack: Pick<Pack, 'limits'>, limits: PackLimits): Record<ExtraItem, number> {
  const count = (item: ExtraItem) => {
    const included = pack.limits[item];
    const has = limits[item];
    return included === null || has === null ? 0 : Math.max(0, has - included);
  };
  return { pointsOfSale: count('pointsOfSale'), workshops: count('workshops') };
}

/**
 * What a period of a plan costs with those numbers (decision 313): its price and its extras. Null
 * when a price it needs wasn't typed: that period is on request.
 */
export function packPrice(pack: Pick<Pack, 'prices' | 'limits' | 'extras'>, period: Period, limits: PackLimits = pack.limits): number | null {
  const base = pack.prices[period];
  if (base === null) return null;
  let total = base;
  const extras = extrasIn(pack, limits);
  for (const item of EXTRA_ITEMS) {
    if (extras[item] === 0) continue;
    const each = pack.extras[item][period];
    if (each === null) return null;
    total += extras[item] * each;
  }
  return total;
}

/** What a year saves against twelve months of the same plan and numbers, when the year is the cheaper. */
export function packYearSaving(pack: Pick<Pack, 'prices' | 'limits' | 'extras'>, limits: PackLimits = pack.limits): number | null {
  const month = packPrice(pack, 'month', limits);
  const year = packPrice(pack, 'year', limits);
  if (month === null || year === null) return null;
  const saving = month * 12 - year;
  return saving > 0 ? saving : null;
}

/** The numbers a shop would start from on a plan: for what it sells more of, what the shop has open (at least what it includes). */
export function limitsFor(pack: Pick<Pack, 'limits' | 'extras'>, counts: PackCounts): PackLimits {
  return limitsWith(pack, { pointsOfSale: counts.pointsOfSale, workshops: counts.workshops });
}

/** The items a shop has more of open than those numbers cover. */
export function itemsOver(limits: PackLimits, counts: PackCounts): PackItem[] {
  return PACK_ITEMS.filter((item) => {
    const limit = limits[item];
    return limit !== null && counts[item] > limit;
  });
}

/** Whether a plan can cover a shop as it is: its extras taken as needed (decision 315). */
export function packFits(pack: Pick<Pack, 'limits' | 'extras'>, counts: PackCounts): boolean {
  return itemsOver(limitsFor(pack, counts), counts).length === 0;
}

/**
 * The limits in force for a shop (decision 317): the numbers it paid for while its paid time runs;
 * none during its free days, nor for Khayt's demo shop.
 */
export function limitsInForce(shop: ShopPlan, limits: PackLimits, now: Date): PackLimits | null {
  return shopAccess(shop, now).state === 'paid' ? limits : null;
}

/** A plan's prices for a shop as it is (decision 318): with the extras its open points of sale and workshops need. */
export interface ShopPrice {
  limits: PackLimits;
  month: number | null;
  year: number | null;
  /** What a year saves against twelve months, when it is the cheaper */
  saving: number | null;
  /** The extras in those prices, item by item */
  extras: Record<ExtraItem, number>;
}

export function shopPrice(pack: Pick<Pack, 'prices' | 'limits' | 'extras'>, counts: PackCounts): ShopPrice {
  const limits = limitsFor(pack, counts);
  return {
    limits,
    month: packPrice(pack, 'month', limits),
    year: packPrice(pack, 'year', limits),
    saving: packYearSaving(pack, limits),
    extras: extrasIn(pack, limits),
  };
}

/** The sections a shop has switched on that a plan doesn't give: on it, they would stop (decision 421). */
export function leftOut(pack: Pick<Pack, 'modules'>, using: readonly ModuleName[]): ModuleName[] {
  return using.filter((m) => !EVERY_PLAN.includes(m) && !pack.modules.includes(m));
}

/**
 * The plan the owner's subscription page starts on (decisions 318 and 421): the one the owner chose,
 * else the shop's own, else the first that fits and gives every section the shop uses, else the first
 * that fits; each only while it fits the shop. Null when none does.
 */
export function startingPack<P extends Pick<Pack, 'id' | 'limits' | 'extras' | 'modules'>>(
  packs: P[],
  counts: PackCounts,
  wanted: string | null,
  current: string | null,
  using: readonly ModuleName[] = [],
): P | null {
  const fitting = packs.filter((p) => packFits(p, counts));
  return fitting.find((p) => p.id === wanted) ?? fitting.find((p) => p.id === current) ?? fitting.find((p) => !leftOut(p, using).length) ?? fitting[0] ?? null;
}

/** Whether one more of an item fits: always without limits in force or without a number for it. */
export function roomFor(limits: PackLimits | null, item: PackItem, count: number): boolean {
  const limit = limits?.[item] ?? null;
  return limit === null || count + 1 <= limit;
}

/** The order plans are listed in: by their month's price, then their year's; those on request last. */
export function byPrice(a: Pick<Pack, 'prices' | 'nameAr'>, b: Pick<Pack, 'prices' | 'nameAr'>): number {
  for (const period of PERIODS) {
    const x = a.prices[period];
    const y = b.prices[period];
    if (x !== y) return x === null ? 1 : y === null ? -1 : x - y;
  }
  return a.nameAr.localeCompare(b.nameAr, 'ar');
}

/* ------------------------------------------------------------------ The console's choices */

/** A whole number typed for an item: in its range, or null. */
export function countOf(typed: string, min: number): number | null {
  const text = toLatinDigits(typed).trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= ITEM_MAX ? value : null;
}

export type ChosenNumbers = { ok: true; limits: PackLimits } | { ok: false; problems: Partial<Record<ExtraItem, { min: number }>> };

/**
 * The numbers Khayt's admin chose for a flexible plan (decision 315), as typed: for each item the
 * plan sells more of, a whole number from what it includes to ITEM_MAX. Items it doesn't sell more
 * of keep the plan's number, whatever was sent.
 */
export function chooseNumbers(pack: Pick<Pack, 'limits' | 'extras'>, typed: Partial<Record<ExtraItem, string>>): ChosenNumbers {
  const chosen: Partial<Record<ExtraItem, number>> = {};
  const problems: Partial<Record<ExtraItem, { min: number }>> = {};
  for (const item of EXTRA_ITEMS) {
    const included = pack.limits[item];
    if (included === null || !sellsExtra(pack, item)) continue;
    const value = countOf(typed[item] ?? '', included);
    if (value === null) problems[item] = { min: included };
    else chosen[item] = value;
  }
  return Object.keys(problems).length ? { ok: false, problems } : { ok: true, limits: limitsWith(pack, chosen) };
}

/* ------------------------------------------------------------------ The console's plan form */

export const PACK_FIELDS = [
  'nameAr',
  'nameEn',
  'lineAr',
  'lineEn',
  'monthPrice',
  'yearPrice',
  'pointsOfSale',
  'workshops',
  'team',
  'tablets',
  'extraPointsOfSaleMonth',
  'extraPointsOfSaleYear',
  'extraWorkshopsMonth',
  'extraWorkshopsYear',
] as const;
export type PackField = (typeof PACK_FIELDS)[number];

/** The form's field for an extra's price. */
export function extraField(item: ExtraItem, period: Period): PackField {
  return `extra${item === 'pointsOfSale' ? 'PointsOfSale' : 'Workshops'}${period === 'month' ? 'Month' : 'Year'}`;
}

/** Why a field was refused, as admin.errors names it. */
export type PackProblem = 'empty' | 'tooLong' | 'price' | 'number' | 'extraWithoutNumber';

/** A plan as the form gives it, before it is kept. */
export type PackInput = Omit<Pack, 'id' | 'retired'>;

export type PackCheck = { ok: true; pack: PackInput } | { ok: false; problems: Partial<Record<PackField, { problem: PackProblem; min?: number; max?: number }>> };

/**
 * The console's plan form, checked (decisions 312 and 313): an Arabic name, and what else is typed
 * right. A number left empty is no limit; a price left empty is on request; an extra's price needs
 * the item to have a number. `modules`: the sections ticked; a name Khayt doesn't know is left out.
 */
export function checkPack(typed: Record<PackField, string>, shown: boolean, modules: readonly string[] = []): PackCheck {
  const problems: Partial<Record<PackField, { problem: PackProblem; min?: number; max?: number }>> = {};
  const text = (field: 'nameAr' | 'nameEn' | 'lineAr' | 'lineEn', max: number, required = false): string | null => {
    const value = typed[field].trim().replace(/\s+/g, ' ');
    if (!value) {
      if (required) problems[field] = { problem: 'empty' };
      return null;
    }
    if ([...value].length > max) problems[field] = { problem: 'tooLong', max };
    return value;
  };
  const price = (field: PackField): number | null => {
    const read = planPriceOf(typed[field]);
    if (!read.ok) problems[field] = { problem: 'price' };
    return read.ok ? read.value : null;
  };
  const number = (item: PackItem): number | null => {
    if (!typed[item].trim()) return null;
    const value = countOf(typed[item], ITEM_MIN[item]);
    if (value === null) problems[item] = { problem: 'number', min: ITEM_MIN[item], max: ITEM_MAX };
    return value;
  };

  const limits: PackLimits = { pointsOfSale: number('pointsOfSale'), workshops: number('workshops'), team: number('team'), tablets: number('tablets') };
  const extra = (item: ExtraItem): PeriodPrices => {
    const prices = { month: price(extraField(item, 'month')), year: price(extraField(item, 'year')) };
    if ((prices.month !== null || prices.year !== null) && !typed[item].trim()) {
      problems[extraField(item, prices.month !== null ? 'month' : 'year')] = { problem: 'extraWithoutNumber' };
    }
    return prices;
  };
  const pack: PackInput = {
    nameAr: text('nameAr', PACK_NAME_MAX, true) ?? '',
    nameEn: text('nameEn', PACK_NAME_MAX),
    lineAr: text('lineAr', PACK_LINE_MAX),
    lineEn: text('lineEn', PACK_LINE_MAX),
    prices: { month: price('monthPrice'), year: price('yearPrice') },
    limits,
    extras: { pointsOfSale: extra('pointsOfSale'), workshops: extra('workshops') },
    modules: modulesIn(modules),
    shown,
  };
  return Object.keys(problems).length ? { ok: false, problems } : { ok: true, pack };
}
