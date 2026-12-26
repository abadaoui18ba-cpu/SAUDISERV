import type { getTranslations } from 'next-intl/server';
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
