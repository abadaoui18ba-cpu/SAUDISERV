import { getLocale, getTranslations } from 'next-intl/server';
import { setLocaleAction } from '@/app/actions/preferences';

/**
 * Switches to the other language with a plain form post, so it works without JavaScript. On a page
 * whose address says its language, `to` is the other language's address, to go to.
 */
export async function LanguageSwitch({ to }: { to?: string }) {
  const t = await getTranslations('shell');
  const other = (await getLocale()) === 'ar' ? 'en' : 'ar';
  return (
    <form action={setLocaleAction}>
      <input type="hidden" name="locale" value={other} />
      {to ? <input type="hidden" name="to" value={to} /> : null}
      <button
        type="submit"
        lang={other}
        className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-line bg-surface px-[18px] font-semibold text-ink hover:bg-surface-2 max-wide:min-h-11"
      >
        {t('otherLanguage')}
      </button>
    </form>
  );
}
