import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Chip } from '@/components/ui/Chip';
import { localName } from '@/i18n/text';
import { currentDevice } from '@/server/workshop';

/** The workshop tablet, outside the shop's menus: which tablet and shop this is, language and theme. */
export default async function WorkshopLayout({ children }: { children: ReactNode }) {
  const [device, locale, t] = await Promise.all([currentDevice(), getLocale(), getTranslations()]);
  const label = device ? t('production.workshop.device', { device: device.name, shop: localName(locale, device.shopNameAr, device.shopNameEn) }) : t('production.workshop.title');
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {t('shell.skipToContent')}
      </a>
      <header className="sticky top-0 z-10 flex min-h-[61px] flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2.5 max-wide:px-4">
        <Link href="/workshop" className="rounded-md text-ink">
          <Wordmark className="block w-[52px]" label={t('brand.home')} />
        </Link>
        <span className="min-w-0 truncate font-semibold">
          <bdi>{label}</bdi>
        </span>
        {device?.isDemo ? <Chip>{t('shell.demoShop')}</Chip> : null}
        <div className="flex-1" />
        <LanguageSwitch />
        <ThemeToggle label={t('shell.switchTheme')} />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 p-5 pb-16 outline-none max-wide:p-4">
        {children}
      </main>
    </div>
  );
}
