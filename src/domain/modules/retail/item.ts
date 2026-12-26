/**
 * Something a shop sells beside what it makes (decisions 488 to 490): how it is sold, its sizes and their
 * barcodes, what so many of it come to, and what a shelf says. Counted in whole pieces, or in centimetres for
 * what is sold by the metre; prices are for one piece or one metre, in halalas.
 */
import { metresInput, parseMetres, parseQuantity } from '../../amounts';
import { toLatinDigits } from '../../phone';

export const GOODS_UNITS = ['piece', 'metre'] as const;
export type GoodsUnit = (typeof GOODS_UNITS)[number];

export function isGoodsUnit(value: unknown): value is GoodsUnit {
  return value === 'piece' || value === 'metre';
}

export const GOODS_NAME_MAX = 60;
export const SIZES_MAX = 30;
export const SIZE_LABEL_MAX = 20;
export const CODE_MAX = 40;

/** What one of the unit is, in what it is counted in. */
const WHOLE: Record<GoodsUnit, number> = { piece: 1, metre: 100 };
/** The most of one thing in one sale: 500 pieces, or 500 metres. */
export const SOLD_MAX: Record<GoodsUnit, number> = { piece: 500, metre: 50_000 };
/** The most a branch may have of a size, or be brought at once: 100,000 pieces or metres. */
export const SHELF_MAX: Record<GoodsUnit, number> = { piece: 100_000, metre: 10_000_000 };

/** A quantity as typed: "12", "٣٫٥" metres; null when it isn't one. */
export function parseGoods(typed: string, unit: GoodsUnit): number | null {
  if (unit === 'metre') return parseMetres(typed);
  const thousandths = parseQuantity(typed, 'piece');
  return thousandths === null ? null : thousandths / 1000;
}

/** A quantity as a field has it: 350 centimetres → "3.5". */
export function goodsInput(quantity: number, unit: GoodsUnit): string {
  return unit === 'metre' ? metresInput(quantity) : String(quantity);
}

/** What so many come to at a price for one piece or metre, to the halala. */
export function amountOf(price: number, quantity: number, unit: GoodsUnit): number {
  return Math.round((price * quantity) / WHOLE[unit]);
}

/* ------------------------------------------------------------------ Sizes */

export type SizesRead = { ok: true; sizes: string[] } | { ok: false; reason: 'tooLong' | 'tooMany' | 'twice' };

/**
 * Sizes or colours typed in one field, with commas or on lines of their own: "55، 58، 60". Numbers may have only
 * spaces between them. None at all is an item without sizes.
 */
export function readSizes(typed: string): SizesRead {
  const text = toLatinDigits(typed).replace(/٫/g, '.').trim();
  const parts = /[,،;؛\n]/.test(text) || !/^[\d.]+(\s+[\d.]+)+$/.test(text) ? text.split(/[,،;؛\n]/) : text.split(/\s+/);
  const sizes = parts.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (sizes.some((s) => s.length > SIZE_LABEL_MAX)) return { ok: false, reason: 'tooLong' };
  if (sizes.length > SIZES_MAX) return { ok: false, reason: 'tooMany' };
  if (new Set(sizes.map((s) => s.toLowerCase())).size < sizes.length) return { ok: false, reason: 'twice' };
  return { ok: true, sizes };
}

export function sizesInput(labels: readonly (string | null)[]): string {
  return labels.filter((l): l is string => l !== null).join('، ');
}

/** A barcode as it is kept and looked for: what a scanner types, without spaces, in capitals and Latin digits; null for none. */
export function readCode(typed: string): string | null {
  return toLatinDigits(typed).replace(/\s+/g, '').toUpperCase() || null;
}

/** Whether what was searched for is a barcode, not the name of something: figures, with Latin letters at most, and no space. */
export function seemsCode(typed: string): boolean {
  return /^(?=.*\d{3})[0-9A-Z._/-]{4,}$/.test(readCode(typed) ?? '') && !/\s/.test(typed.trim());
}

/* ------------------------------------------------------------------ Names */

export interface GoodsName {
  nameAr: string;
  nameEn: string | null;
}

/** One size of an item, by name: "شماغ (58)". */
export function sizeName(item: GoodsName, label: string | null): GoodsName {
  const of = (name: string) => (label === null ? name : `${name} (${label})`);
  return { nameAr: of(item.nameAr), nameEn: item.nameEn === null ? null : of(item.nameEn) };
}

/** As a sale's line, its receipt and its invoice say it: what is sold by the metre has its metres in its name, "قماش بالمتر (3.5 م)". */
export function lineName(item: GoodsName, label: string | null, unit: GoodsUnit, quantity: number): GoodsName {
  if (unit === 'piece') return sizeName(item, label);
  const in_ = (comma: string, m: string) => [label, `${metresInput(quantity)} ${m}`].filter((p) => p !== null).join(comma);
  return { nameAr: `${item.nameAr} (${in_('، ', 'م')})`, nameEn: item.nameEn === null ? null : `${item.nameEn} (${in_(', ', 'm')})` };
}

/* ------------------------------------------------------------------ What a shelf says */

/** unknown: nobody counted it, and none came; under: more was sold than there was, so it has to be counted. */
export type ShelfState = 'unknown' | 'under' | 'none' | 'low' | 'enough';

export function shelfState({ has, known, min }: { has: number; known: boolean; min: number | null }): ShelfState {
  if (!known) return 'unknown';
  if (has < 0) return 'under';
  if (has === 0) return 'none';
  return min !== null && has < min ? 'low' : 'enough';
}

/** What the shop should look at first; an item is as its size that says the most. */
const LOUDEST: readonly ShelfState[] = ['under', 'none', 'low', 'unknown', 'enough'];

export function loudest(states: readonly ShelfState[]): ShelfState {
  return LOUDEST.find((s) => states.includes(s)) ?? 'unknown';
}

/** What ran out of something there still is some of: a whole size of it, or only what one of the branches had; null when there is none at all, or when it didn't run out. */
export function outOf(sizes: readonly { has: number; known: boolean; state: ShelfState }[]): 'size' | 'branch' | null {
  const known = sizes.filter((s) => s.known);
  if (loudest(sizes.map((s) => s.state)) !== 'none' || known.every((s) => s.has <= 0)) return null;
  return known.some((s) => s.has <= 0) ? 'size' : 'branch';
}

/** What a branch has of a size. */
export interface Shelf {
  /** The shop's customers buy there: what it wants to have is for each such branch */
  showroom: boolean;
  has: number;
  known: boolean;
}

/** A size over the shop's branches: all there is, what the showroom that says the most says, and whether one of them needs more. In a workshop only what is missing counts. */
export function overBranches(shelves: readonly Shelf[], min: number | null): { has: number; known: boolean; state: ShelfState; low: boolean } {
  const known = shelves.filter((s) => s.known);
  const sold = known.filter((s) => s.showroom).map((s) => shelfState({ ...s, min }));
  const states = [...sold, ...known.filter((s) => !s.showroom && s.has < 0).map(() => 'under' as const)];
  return {
    has: known.reduce((sum, s) => sum + s.has, 0),
    known: known.length > 0,
    state: states.length ? loudest(states) : known.length ? 'enough' : 'unknown',
    low: sold.some((s) => runsLow(s, min)),
  };
}

/** Worth buying more of: under what the shop wants to have, or finished where it wants to have any. */
export function runsLow(state: ShelfState, min: number | null): boolean {
  return state === 'low' || (min !== null && min > 0 && (state === 'none' || state === 'under'));
}
