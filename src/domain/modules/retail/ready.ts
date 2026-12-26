/**
 * What men's shops in Saudi Arabia sell beside the thobes they make, to tick instead of typing (decision 487).
 * The names, how each is sold and the sizes are those that ten such shops have on their own sites (December
 * 2026). There is no price: Khayt doesn't know one. What isn't here is the shop's own, under "other".
 */
import type { GoodsUnit } from './item';

/** Items of the shop's own typed at once, at most. */
export const OWN_ITEMS_MAX = 20;

/** In the order they are shown. */
export const GOODS_GROUPS = ['head', 'ready', 'under', 'access', 'feet', 'scent', 'cloth', 'gifts', 'other'] as const;
export type GoodsGroup = (typeof GOODS_GROUPS)[number];

export function isGoodsGroup(value: unknown): value is GoodsGroup {
  return typeof value === 'string' && (GOODS_GROUPS as readonly string[]).includes(value);
}

export interface ReadyItem {
  key: string;
  group: Exclude<GoodsGroup, 'other'>;
  nameAr: string;
  nameEn: string;
  unit: GoodsUnit;
  /** What those shops list; the shop changes them */
  sizes: readonly string[];
}

const HEAD = ['55', '58', '60', '62'] as const;

const of = (group: ReadyItem['group'], items: readonly [key: string, ar: string, en: string, sizes?: readonly string[]][], unit: GoodsUnit = 'piece'): ReadyItem[] =>
  items.map(([key, nameAr, nameEn, sizes = []]) => ({ key, group, nameAr, nameEn, unit, sizes }));

export const READY_ITEMS: readonly ReadyItem[] = [
  ...of('head', [
    ['shemagh', 'شماغ', 'Shemagh', HEAD],
    ['ghutra', 'غترة', 'Ghutra', HEAD],
    ['igal', 'عقال', 'Igal', ['50', '51', '52', '53', '54']],
    ['cap', 'طاقية', 'Taqiyah cap', ['20', '20.5', '21', '21.5', '22', '22.5']],
  ]),
  ...of('ready', [
    ['thobe', 'ثوب جاهز', 'Ready-made thobe'],
    ['kidThobe', 'ثوب ولادي جاهز', 'Ready-made boys’ thobe'],
    ['bisht', 'بشت', 'Bisht'],
    ['vest', 'سديري', 'Vest'],
    ['farwa', 'فروة', 'Farwa'],
    ['shirt', 'قميص', 'Shirt'],
    ['robe', 'روب', 'Robe'],
    ['winter', 'ملابس شتوية', 'Winter clothes'],
  ]),
  ...of('under', [
    ['longSirwal', 'سروال طويل', 'Long sirwal'],
    ['shortSirwal', 'سروال قصير', 'Short sirwal'],
    ['undershirt', 'فنيلة', 'Undershirt'],
    ['bermuda', 'برمودا', 'Bermuda shorts'],
    ['socks', 'جوارب', 'Socks'],
    ['winterSocks', 'جوارب شتوية', 'Winter socks'],
  ]),
  ...of('access', [
    ['cufflinks', 'كبك', 'Cufflinks'],
    ['pen', 'قلم', 'Pen'],
    ['misbaha', 'سبحة', 'Misbaha'],
    ['ring', 'خاتم', 'Ring'],
    ['watch', 'ساعة', 'Watch'],
    ['stick', 'عصا', 'Walking stick'],
  ]),
  ...of('feet', [
    ['eastern', 'حذاء شرقي', 'Traditional sandals'],
    ['sandals', 'نعال', 'Sandals'],
    ['slippers', 'شبشب', 'Slippers'],
    ['shoes', 'حذاء رجالي', 'Men’s shoes'],
  ]),
  ...of('scent', [
    ['perfume', 'عطر', 'Perfume'],
    ['oudOil', 'دهن عود', 'Oud oil'],
    ['incense', 'بخور', 'Incense'],
    ['burner', 'مبخرة', 'Incense burner'],
  ]),
  ...of('cloth', [['cloth', 'قماش بالمتر', 'Cloth by the metre']], 'metre'),
  ...of('gifts', [
    ['towel', 'منشفة', 'Towel'],
    ['prayerMat', 'سجادة صلاة', 'Prayer mat'],
    ['giftSet', 'طقم هدية', 'Gift set'],
  ]),
];

const BY_KEY = new Map(READY_ITEMS.map((r, i) => [r.key, { item: r, place: i }]));

export function readyItem(key: unknown): ReadyItem | null {
  return typeof key === 'string' ? (BY_KEY.get(key)?.item ?? null) : null;
}

/** The items of a shop as its pages list them: by group, those of the ready list in its order, then its own by name. */
export function byShelf(a: { group: string; ready: string | null; nameAr: string }, b: { group: string; ready: string | null; nameAr: string }): number {
  const group = (g: string) => (isGoodsGroup(g) ? GOODS_GROUPS.indexOf(g) : GOODS_GROUPS.length);
  const place = (r: string | null) => (r === null ? READY_ITEMS.length : (BY_KEY.get(r)?.place ?? READY_ITEMS.length));
  return group(a.group) - group(b.group) || place(a.ready) - place(b.ready) || a.nameAr.localeCompare(b.nameAr, 'ar');
}
