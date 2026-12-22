import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from './LanguageSwitch';
import { ThemeToggle } from './ThemeToggle';

/**
 * One column under the wordmark, outside the back office (decision 306): a shop's welcome and its
 * subscription page, and My account while no shop opens. No hero, so on a phone what the page is
 * about comes first.
 */
export async function PlainShell({ children }: { children: ReactNode }) {
  const [t, privacy, brand] = await Promise.all([getTranslations('shell'), getTranslations('privacy'), getTranslations('brand')]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {t('skipToContent')}
      </a>
      <header className="mx-auto flex w-full max-w-[1080px] items-center gap-2 px-5 py-3 max-wide:px-4">
        <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center rounded-lg text-ink">
          <Wordmark className="block w-[76px]" label={brand('home')} />
        </Link>
        <span className="ms-auto" />
        <LanguageSwitch />
        <ThemeToggle label={t('switchTheme')} />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col gap-4 px-5 pb-10 outline-none max-wide:px-4 wide:pt-4">
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-[1080px] justify-end px-5 pb-6 max-wide:px-4">
        <Link href="/privacy" prefetch={false} className="inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4 hover:text-ink">
          {privacy('link')}
        </Link>
      </footer>
    </div>
  );
}
