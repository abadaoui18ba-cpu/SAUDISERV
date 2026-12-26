import type { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { MonthNav } from '@/components/ui/MonthNav';
import type { Month } from '@/domain/calendar';
import { formatMonth } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';

export type BooksT = Awaited<ReturnType<typeof getTranslations<'books'>>>;

/** What a tab of the accounts gets. */
export interface TabProps {
  locale: string;
  t: BooksT;
}

export const LINK = 'text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink';

export const nameOf = (x: { nameAr: string; nameEn: string | null }, locale: string): string => isolate(localName(locale, x.nameAr, x.nameEn));

/** The month a tab shows, with the one before and after. */
export function MonthOf({ tab, month, before, after, locale, t }: TabProps & { tab: string | null; month: Month; before: Month | null; after: Month | null }) {
  const to = (m: Month | null) => (m ? { href: `/accounts?${tab ? `tab=${tab}&` : ''}month=${m}`, name: formatMonth(m, locale) } : null);
  return <MonthNav label={t('months')} name={formatMonth(month, locale)} before={to(before)} after={to(after)} />;
}

/** A row of a long list on a phone: its name and its amount, and what else there is to say under them. */
export function Brief({ name, amount, under, end, action }: { name: ReactNode; amount: ReactNode; under: ReactNode; end?: ReactNode; action?: ReactNode }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3"><span className="min-w-0">{name}</span><span className="flex-none [font-variant-numeric:tabular-nums]">{amount}</span></span>
      <span className="flex items-center justify-between gap-3 text-[12.5px] text-muted"><span className="min-w-0 flex-1">{under}</span>{end ? <span className="flex-none [font-variant-numeric:tabular-nums]">{end}</span> : null}{action}</span>
    </span>
  );
}

/** A share of a price, with the sign that amounts have. */
export const shareText = (n: number, t: BooksT): string => `${n < 0 ? '−' : ''}${t('percent', { n: Math.abs(n) })}`;
