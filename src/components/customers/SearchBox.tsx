import { getTranslations } from 'next-intl/server';
import { Icon } from '@/components/ui/Icon';
import { buttonClass } from '@/components/ui/Button';

/** The counter starts here: a name, a whole number to open the customer, or part of one. Works without JavaScript. */
export async function SearchBox({ query, autoFocus }: { query: string; autoFocus?: boolean }) {
  const t = await getTranslations('customers.search');
  return (
    <form action="/customers" method="get" role="search" className="flex min-w-0 gap-2">
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">{t('label')}</span>
        <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder={t('placeholder')}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          // The counter types the customer's number first (brief rule 1).
          autoFocus={autoFocus}
          className="min-h-11 w-full min-w-0 rounded-full border border-line bg-surface ps-10 pe-4 text-ink placeholder:text-muted"
        />
      </label>
      <button type="submit" className={buttonClass('secondary')}>
        {t('submit')}
      </button>
    </form>
  );
}
