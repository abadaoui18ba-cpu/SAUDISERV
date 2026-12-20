import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { ThemeToggle } from '@/components/shell/ThemeToggle';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Khayt's own screens for its team (src/server/admins.ts), outside any shop: the wordmark, the
 * language and the theme. Each page checks the person is an admin (requireAdmin); anyone else gets
 * the 404 page in this frame, which says nothing about what is here.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [shell, root] = await Promise.all([getTranslations('shell'), getTranslations()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {shell('skipToContent')}
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-[1240px] items-center gap-2 px-5 py-3 max-wide:px-4">
          <Link href="/" prefetch={false} className="me-auto inline-flex min-h-11 items-center">
            <Wordmark className="block w-[52px] text-ink" label={root('meta.title')} />
          </Link>
          <LanguageSwitch />
          <ThemeToggle label={shell('switchTheme')} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-4 px-5 py-6 outline-none max-wide:px-4 max-wide:py-4">
        {children}
      </main>
    </div>
  );
}
