import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Help } from '@/components/brand/AskKhayt';
import { Wordmark } from '@/components/brand/Wordmark';
import { Chip } from '@/components/ui/Chip';
import { LanguageSwitch } from './LanguageSwitch';
import { ThemeToggle } from './ThemeToggle';

/** The bar above every page: the shop being worked in, help (Khayt's team, for its owner), language and theme. */
export async function TopBar({ shop, isDemo, owner }: { shop: string; isDemo: boolean; owner: boolean }) {
  const t = await getTranslations();
  return (
    <header className="sticky top-0 z-10 flex min-h-[61px] flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2.5 max-wide:px-4">
      <Link href="/" className="rounded-md text-ink wide:hidden">
        <Wordmark className="block w-[52px]" label={t('brand.home')} />
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2 max-wide:hidden">
        <span className="truncate font-semibold">{shop}</span>
        {isDemo ? <Chip>{t('shell.demoShop')}</Chip> : null}
      </div>
      <div className="flex-1 wide:hidden" />
      <Help shop={shop} owner={owner} />
      <LanguageSwitch />
      <ThemeToggle label={t('shell.switchTheme')} />
    </header>
  );
}
