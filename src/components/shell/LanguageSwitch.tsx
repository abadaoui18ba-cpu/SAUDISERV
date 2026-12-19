import { getLocale, getTranslations } from 'next-intl/server';
import { setLocaleAction } from '@/app/actions/preferences';

/** Switches to the other language with a plain form post, so it works without JavaScript. */
export async function LanguageSwitch() {
  const t = await getTranslations('shell');
  const other = (await getLocale()) === 'ar' ? 'en' : 'ar';
  return (
    <form action={setLocaleAction}>
      <input type="hidden" name="locale" value={other} />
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
