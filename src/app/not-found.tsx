import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

export default async function NotFound() {
  const t = await getTranslations('errors');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 p-6">
      <h1 className="k-title m-0 text-[28px] font-semibold">{t('notFoundTitle')}</h1>
      <p className="m-0 text-muted">{t('notFoundBody')}</p>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-full bg-ink px-[18px] font-semibold text-bg no-underline">
        {t('backHome')}
      </Link>
    </main>
  );
}
