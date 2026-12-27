import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { isLocale } from '@/i18n/config';
import { localPath } from '@/i18n/urls';

/**
 * The knowledge center's page: Khayt's mark, the other language, the article or the list, and the
 * way to sign up. `path` is the page's Arabic address. Links between these pages are plain ones:
 * the address says the language, which only a whole page load reads.
 */
export async function Frame({ path, children }: { path: string; children: ReactNode }) {
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : 'ar';
  const t = await getTranslations();
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-5 text-ink sm:px-6">
      <header className="flex items-center gap-4">
        <a href={localPath('/', locale)} className="inline-flex min-h-11 items-center">
          <Wordmark className="h-9" label={t('knowledge.home')} />
        </a>
        <a href={localPath('/knowledge', locale)} className="me-auto inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline">
          {t('knowledge.name')}
        </a>
        <LanguageSwitch to={localPath(path, locale === 'ar' ? 'en' : 'ar')} />
      </header>
      <main className="flex flex-col gap-8">{children}</main>
      <aside className="flex flex-col items-start gap-2 rounded-[var(--r)] bg-surface-2 p-5">
        <p className="text-lg font-bold">{t('knowledge.cta.title')}</p>
        <p className="text-muted">{t('knowledge.cta.body')}</p>
        <a href="/sign-up" className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-brand-ink">
          {t('knowledge.cta.button')}
        </a>
      </aside>
      <footer className="mt-auto flex gap-5 border-t border-line pt-4 text-sm text-muted">
        <a href={localPath('/', locale)} className="inline-flex min-h-11 items-center underline">
          {t('knowledge.home')}
        </a>
        <a href="/privacy" className="inline-flex min-h-11 items-center underline">
          {t('privacy.link')}
        </a>
      </footer>
    </div>
  );
}
