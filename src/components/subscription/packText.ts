import type { getTranslations } from 'next-intl/server';
import type { ModuleName } from '@/domain/modules';
import { PERIODS } from '@/domain/subscription';
import { isExtraItem, PACK_ITEMS, sellsExtra, type Pack, type PackCounts, type PackItem, type PackLimits, type PeriodPrices } from '@/domain/packs';
import { formatMoney } from '@/i18n/format';

/*
 * A plan in words (decisions 312 and 313), for the owner's subscription page, Setup and the
 * console: what it covers, item by item, and its prices. Takes the `packs` messages' translator,
 * so a server page and a client form say it the same way.
 */

/** The `packs` namespace's translator, as getTranslations('packs') and useTranslations('packs') give it. */
export type PackT = Awaited<ReturnType<typeof getTranslations<'packs'>>>;

/** Each period's price in words ("SAR 49 a month", "SAR 490 a year"), for the periods that have one. */
export function periodPriceLines(t: PackT, prices: PeriodPrices, locale: string): string[] {
  return PERIODS.flatMap((period) => {
    const price = prices[period];
    return price === null ? [] : [t(period, { price: formatMoney(price, locale) })];
  });
}

/** An extra's price inside a sentence: "SAR 49 a month or SAR 490 a year". */
export function eitherPrice(t: PackT, prices: PeriodPrices, locale: string): string {
  const [first, second] = periodPriceLines(t, prices, locale);
  return second ? t('either', { first: first ?? '', second }) : (first ?? '');
}

/** One item of a plan: "2 workshop tablets", "Points of sale without limit", or "Includes 1 point of sale, and SAR 49 a month for each extra one". */
export function itemText(t: PackT, pack: Pick<Pack, 'limits' | 'extras'>, item: PackItem, locale: string): string {
  const limit = pack.limits[item];
  if (limit === null) return t(`unlimited.${item}`);
  const count = t(`count.${item}`, { count: limit });
  if (!isExtraItem(item) || !sellsExtra(pack, item)) return count;
  const price = eitherPrice(t, pack.extras[item], locale);
  // None included (a workshop can be): each one is an extra.
  if (limit === 0) return t(`extraOnly.${item}`, { price });
  return `${t('included', { what: count })}${locale === 'ar' ? '، ' : ', '}${t(`extra.${item}`, { price })}`;
}

/** Every item of a plan, in order. */
export function coverLines(t: PackT, pack: Pick<Pack, 'limits' | 'extras'>, locale: string): string[] {
  return PACK_ITEMS.map((item) => itemText(t, pack, item, locale));
}

/** The sections' names, as getTranslations('activity.modules') gives them. */
export type SectionT = Awaited<ReturnType<typeof getTranslations<'activity.modules'>>>;

/** Sections by name, in a sentence: "Stock and Accounts". */
export function sectionNames(name: SectionT, modules: readonly ModuleName[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(modules.map((m) => name(m)));
}

/** How much of an item is open against its number: "2 of 3", or "2, no limit". */
export function usedText(t: PackT, limits: PackLimits, counts: PackCounts, item: PackItem): string {
  const limit = limits[item];
  return limit === null ? t('usedFree', { used: counts[item] }) : t('used', { used: counts[item], limit });
}

/** Whether a shop has as many of an item open as its plan covers. */
export function isFull(limits: PackLimits | null, counts: PackCounts, item: PackItem): boolean {
  const limit = limits?.[item] ?? null;
  return limit !== null && counts[item] >= limit;
}
