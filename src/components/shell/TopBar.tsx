import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { setLocaleAction } from '@/app/actions/preferences';
import { Wordmark } from '@/components/brand/Wordmark';
import { ThemeToggle } from './ThemeToggle';

export async function TopBar() {
  const t = await getTranslations();
  const other = (await getLocale()) === 'ar' ? 'en' : 'ar';

  return (
    <header className="sticky top-0 z-10 flex min-h-[61px] flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2.5 max-wide:px-4">
      <Link href="/" className="rounded-md text-ink wide:hidden">
        <Wordmark className="block w-[52px]" label={t('brand.home')} />
      </Link>
      <div className="min-w-0 flex-1" />
      <form action={setLocaleAction}>
        <input type="hidden" name="locale" value={other} />
        <button
          type="submit"
          lang={other}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-line bg-surface px-[18px] font-semibold text-ink hover:bg-surface-2 max-wide:min-h-11"
        >
          {t('shell.otherLanguage')}
        </button>
      </form>
      <ThemeToggle label={t('shell.switchTheme')} />
    </header>
  );
}
