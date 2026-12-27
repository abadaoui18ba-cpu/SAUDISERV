import { getTranslations } from 'next-intl/server';
import { Icon } from '@/components/ui/Icon';
import { buttonClass } from '@/components/ui/Button';

/**
 * The counter starts here: a name, a whole number to open the customer, or part of one. Works without JavaScript.
 * In the list's column (`narrow`) the magnifier is the button, so that the field keeps the room to type.
 */
export async function SearchBox({ action = '/customers', query, autoFocus, narrow }: { action?: string; query: string; autoFocus?: boolean; narrow?: boolean }) {
  const t = await getTranslations('customers.search');
  return (
    <form action={action} method="get" role="search" className="relative flex min-w-0 gap-2">
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">{t('label')}</span>
        {narrow ? null : <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />}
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
          // The browser keeps room at the end of the field for its own clear button.
          className={`min-h-11 w-full min-w-0 rounded-full border border-line bg-surface ps-10 ${narrow ? 'pe-1' : 'pe-2'} text-ink placeholder:text-muted`}
        />
      </label>
      {narrow ? (
        <button type="submit" aria-label={t('submit')} className="absolute inset-y-0 start-0 grid w-10 cursor-pointer place-items-center rounded-full text-muted hover:text-ink">
          <Icon name="search" />
        </button>
      ) : (
        <button type="submit" className={buttonClass('secondary')}>
          {t('submit')}
        </button>
      )}
    </form>
  );
}
