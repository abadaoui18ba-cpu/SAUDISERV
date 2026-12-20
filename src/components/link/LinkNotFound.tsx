import { getTranslations } from 'next-intl/server';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';

/** A customer's link that never existed, or whose design, order or customer is gone: nothing about any shop is shown. */
export async function LinkNotFound() {
  const t = await getTranslations('customerLink.notFound');
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 p-6">
      <span aria-hidden="true" className="w-16 text-ink">
        <Wordmark label="Khayt" className="block h-auto w-full" />
      </span>
      <h1 className="k-title m-0 text-[28px] font-semibold">{t('title')}</h1>
      <p className="m-0 text-base text-muted">{t('body')}</p>
      <LanguageSwitch />
    </main>
  );
}
