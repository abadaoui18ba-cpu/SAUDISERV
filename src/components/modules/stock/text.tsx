import type { getTranslations } from 'next-intl/server';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { colourName } from '@/components/studio/text';
import type { SupplyUnit } from '@/domain/amounts';
import type { StudioCloth } from '@/domain/modules/stock/cloth';
import type { ClothState } from '@/domain/modules/stock/standing';
import { isolate, localName } from '@/i18n/text';

export type StockT = Awaited<ReturnType<typeof getTranslations<'stock'>>>;
export type CatalogT = Awaited<ReturnType<typeof getTranslations<'catalog'>>>;

/** What a tab of the stock's page gets. */
export interface TabProps {
  locale: string;
  t: StockT;
}

/** "Japanese blend · Soft white · Plain": the studio's cloth it is. */
export function lookText(tc: CatalogT, look: StudioCloth): string {
  return [tc(`cloths.${look.cloth}`), colourName(tc, look.colour), tc(`patterns.${look.pattern}`)].join(' · ');
}

const STATE_TONE: Record<ClothState, ChipTone> = { short: 'bad', none: 'idle', low: 'late', enough: 'good' };

export function ClothChip({ cloth, t }: { cloth: { active: boolean; state: ClothState; low: boolean }; t: StockT }) {
  if (!cloth.active && cloth.state !== 'short') return <Chip>{t('states.off')}</Chip>;
  return <Chip tone={cloth.state === 'none' && cloth.low ? 'late' : STATE_TONE[cloth.state]}>{t(`states.${cloth.state}`)}</Chip>;
}

/** Thousandths of a supply's unit, as a shop says it: "86 pcs", "9.3 m". */
export function quantityText(t: StockT, thousandths: number, unit: SupplyUnit): string {
  const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(Math.abs(thousandths) / 1000);
  return `${thousandths < 0 ? '−' : ''}${t(`quantity.${unit}`, { count })}`;
}

/** A list of numbers inside a sentence: "12, 13". */
export const listOf = (items: readonly (string | number)[], locale: string): string => items.join(locale === 'en' ? ', ' : '، ');

/** The first cloths of a list, under its figure. Their names have commas of their own: "Korean, white". */
export const clothNames = (cloths: readonly { nameAr: string; nameEn: string | null }[], locale: string): string =>
  cloths.slice(0, 2).map((c) => isolate(localName(locale, c.nameAr, c.nameEn))).join(' · ');
