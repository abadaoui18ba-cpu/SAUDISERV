import type { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { colourName } from '@/components/studio/text';
import { colourHex } from '@/domain/catalog';
import type { SupplyUnit } from '@/domain/modules/stock/amounts';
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

const LOOK = 'repeating-linear-gradient(135deg, var(--idle-bg) 0 3px, var(--surface) 3px 6px)';
/** The colour a cloth is shown in: the studio's, or hatching for one that isn't the studio's. */
export const clothColour = (studio: StudioCloth | null): string => (studio ? colourHex(studio.colour) : LOOK);

/** A cloth's colour beside its name (the prototype's `.sw`). */
export function Swatch({ studio, large = false }: { studio: StudioCloth | null; large?: boolean }) {
  return <span aria-hidden="true" className={`inline-block flex-none border border-ink/20 ${large ? 'size-[34px] rounded-lg' : 'size-4 rounded'}`} style={{ background: clothColour(studio) }} />;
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

/** A cloth with its colour, its name and a line under them. */
export function ClothName({ cloth, locale, sub }: { cloth: { nameAr: string; nameEn: string | null; studio: StudioCloth | null }; locale: string; sub?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 flex-none">
        <Swatch studio={cloth.studio} />
      </span>
      <span className="flex min-w-0 flex-col">
        <bdi className="[overflow-wrap:anywhere]">{localName(locale, cloth.nameAr, cloth.nameEn)}</bdi>
        {sub ? <small className="text-[12.5px] font-normal text-muted">{sub}</small> : null}
      </span>
    </span>
  );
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
