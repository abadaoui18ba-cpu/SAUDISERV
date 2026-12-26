import type { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { loudest, outOf, type GoodsUnit, type ShelfState } from '@/domain/modules/retail/item';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';

export type RetailT = Awaited<ReturnType<typeof getTranslations<'retail'>>>;

/** What a tab of the products gets. */
export interface TabProps {
  locale: string;
  t: RetailT;
}

/** The button of a long form, in reach while the form is filled in; on a phone it stays over the menu. */
export const IN_REACH = 'sticky bottom-4 z-10 self-start max-wide:bottom-[calc(76px+env(safe-area-inset-bottom))]';

export const LINK = 'text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink';

export const nameOf = (x: { nameAr: string; nameEn: string | null }, locale: string): string => isolate(localName(locale, x.nameAr, x.nameEn));

/** How much there is of something: pieces as they are, what is sold by the metre in metres. `signed`: a plus before what came. */
export function amountText(quantity: number, unit: GoodsUnit, locale: string, signed = false): string {
  const amount = Math.abs(quantity), text = unit === 'metre' ? formatMetres(amount, locale) : String(amount), sign = quantity < 0 ? '−' : signed && quantity > 0 ? '+' : '';
  // The mark keeps the sign before the figure in Arabic too, where it would go after it.
  return sign ? `\u200e${sign}${text}` : text;
}

/** Several of them in a sentence: "شماغ، عقال" / "Shemagh, Igal". */
export const listOf = (items: readonly string[], locale: string): string => items.join(locale === 'en' ? ', ' : '، ');

/** The price of one, "120 SAR", or of a metre, "80 SAR a metre". */
export const priceText = (price: number, unit: GoodsUnit, locale: string, t: RetailT): string => t(`per.${unit}`, { price: formatMoney(price, locale) });

const TONE: Record<ShelfState, ChipTone> = { unknown: 'idle', under: 'bad', none: 'late', low: 'late', enough: 'good' };

const OUT = { size: 'states.outOfSize', branch: 'states.outInBranch' } as const;

/** What the shelves say of an item's sizes, or that it isn't sold any more. */
export function StateChip({ sizes, active = true, t }: { sizes: readonly { has: number; known: boolean; state: ShelfState }[]; active?: boolean; t: RetailT }) {
  if (!active) return <Chip>{t('states.gone')}</Chip>;
  const state = loudest(sizes.map((s) => s.state)), out = outOf(sizes);
  return <Chip tone={TONE[state]}>{t(out ? OUT[out] : `states.${state}`)}</Chip>;
}

/** Ink of a size's figure, where it stands beside others. */
export const STATE_INK: Record<ShelfState, string> = { unknown: 'text-muted', under: 'text-bad', none: 'text-late', low: 'text-late', enough: '' };

/** A row of a long list on a phone: its name and its amount, and what else there is to say under them. */
export function Brief({ name, amount, under, chip }: { name: ReactNode; amount: ReactNode; under: ReactNode; chip?: ReactNode }) {
  return (
    <span className="flex flex-col gap-1 py-2.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 font-semibold">{name}</span>
        <span className="flex-none font-semibold [font-variant-numeric:tabular-nums]">{amount}</span>
      </span>
      <span className="flex items-center justify-between gap-3 text-[12.5px] text-muted">
        <span className="min-w-0 flex-1">{under}</span>
        {chip ? <span className="flex-none">{chip}</span> : null}
      </span>
    </span>
  );
}
