import type { getTranslations } from 'next-intl/server';
import type { OfferKind } from '@/domain/modules/reach/card';
import { formatDay } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { OfferRow } from '@/server/modules/reach/offers';

export type ReachT = Awaited<ReturnType<typeof getTranslations<'reach'>>>;

/** What a tab of the marketing gets. */
export interface TabProps {
  locale: string;
  t: ReachT;
}

export const LINK = 'text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink';

export const nameOf = (x: { nameAr: string; nameEn: string | null }, locale: string): string => isolate(localName(locale, x.nameAr, x.nameEn));

/** What an offer gives, in a line: "One of every 5 thobes is free, on one order". */
export function ruleOf(o: Pick<OfferRow, 'kind' | 'percent' | 'every' | 'until'>, { t, locale }: TabProps): string {
  const rules: Record<OfferKind, string> = {
    every: t('offers.rules.every', { every: o.every ?? 0, percent: o.percent }),
    family: t('offers.rules.family', { percent: o.percent }),
    until: t('offers.rules.until', { percent: o.percent }),
    back: t('offers.rules.back', { percent: o.percent }),
    card: t('offers.rules.card', { every: o.every ?? 0, percent: o.percent }),
  };
  return o.until ? `${rules[o.kind]} ${t('offers.rules.ends', { day: formatDay(o.until, locale) })}` : rules[o.kind];
}
