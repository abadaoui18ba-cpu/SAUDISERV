'use client';

import { useTranslations } from 'next-intl';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('errors');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 p-6">
      <h1 className="k-title m-0 text-[28px] font-semibold">{t('errorTitle')}</h1>
      <p className="m-0 text-muted">{t('errorBody')}</p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-full border-0 bg-ink px-[18px] font-semibold text-bg"
      >
        {t('retry')}
      </button>
    </main>
  );
}
