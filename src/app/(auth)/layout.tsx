import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Hero } from '@/components/brand/Hero';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { ThemeToggle } from '@/components/shell/ThemeToggle';

/** Signing in, choosing a shop and creating one: the hero beside a single card. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const [t, privacy] = await Promise.all([getTranslations('shell'), getTranslations('privacy')]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {t('skipToContent')}
      </a>
      <header className="flex items-center justify-end gap-2 px-5 py-3 max-wide:px-4">
        <LanguageSwitch />
        <ThemeToggle label={t('switchTheme')} />
      </header>
      <div className="mx-auto grid w-full max-w-[1180px] flex-1 content-start items-start gap-5 px-5 pb-10 max-wide:px-4 wide:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] wide:pt-6">
        <Hero />
        <main id="main" tabIndex={-1} className="flex min-w-0 flex-col gap-4 outline-none">
          {children}
        </main>
      </div>
      <footer className="mx-auto flex w-full max-w-[1180px] justify-end px-5 pb-6 max-wide:px-4">
        <Link href="/privacy" prefetch={false} className="inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4 hover:text-ink">
          {privacy('link')}
        </Link>
      </footer>
    </div>
  );
}
