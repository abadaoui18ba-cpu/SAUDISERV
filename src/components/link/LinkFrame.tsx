import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { Icon } from '@/components/ui/Icon';
import { formatSaudiPhone } from '@/domain/phone';
import { localName } from '@/i18n/text';

/**
 * A customer's link page (the prototype's customer phone): the shop on a dark band at the
 * top, with its logo, and Khayt small at the end; the shop's phone and the privacy notice at the
 * bottom. No menu and no sign-in: the customer sees this one page.
 */
export async function LinkFrame({
  shop,
  logoSrc,
  subtitle,
  phone,
  children,
}: {
  shop: { nameAr: string; nameEn: string | null };
  logoSrc: string | null;
  /** Who and what the page is about, when it may say so */
  subtitle?: string | null;
  /** E.164 */
  phone: string | null;
  children: ReactNode;
}) {
  const locale = await getLocale();
  const [t, privacy] = await Promise.all([getTranslations('customerLink'), getTranslations('privacy')]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="k-dark border-b border-line bg-bg text-ink">
        <div className="mx-auto flex w-full max-w-[1080px] items-center gap-3 px-5 py-3 max-wide:px-4">
          {logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- the shop's logo, served by the link
            <img src={logoSrc} alt="" className="size-11 flex-none rounded-[10px] bg-white object-contain p-1" />
          ) : null}
          <div className="min-w-0 flex-1">
            <b dir="auto" className="block w-fit max-w-full truncate font-display text-lg leading-tight font-semibold">
              {localName(locale, shop.nameAr, shop.nameEn)}
            </b>
            {subtitle ? <small className="block truncate text-[13px] text-muted">{subtitle}</small> : null}
          </div>
          <LanguageSwitch />
          <span aria-hidden="true" className="w-[46px] flex-none text-ink max-[430px]:hidden">
            <Wordmark label="Khayt" className="block h-auto w-full" />
          </span>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col gap-5 px-5 py-6 max-wide:px-4 max-wide:py-4">
        {children}
        <footer className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4 text-muted">
          {phone ? (
            <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
              {t('callShop')}
              <a href={`tel:${phone}`} dir="ltr" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline-offset-4 hover:underline">
                <Icon name="mobile" size={16} />
                {formatSaudiPhone(phone)}
              </a>
            </p>
          ) : null}
          <Link href="/privacy" prefetch={false} className="ms-auto inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:text-ink">
            {privacy('link')}
          </Link>
        </footer>
      </main>
    </div>
  );
}
