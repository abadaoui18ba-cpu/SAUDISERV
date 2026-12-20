import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { requireTaker } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('phoneOrder'))('title') };
}

/**
 * The phone's four steps to an order (the prototype's phone app), full screen: no menus, the
 * step's own header, and its main action at the foot of the screen. The steps run in the
 * browser: they get the texts of the customer, studio and order screens they reuse.
 */
export default async function TakeLayout({ children }: { children: ReactNode }) {
  await requireTaker();
  const [{ errors, forms, phoneOrder, catalog, studio, orders, customers }, t] = await Promise.all([getMessages(), getTranslations('shell')]);
  const { form, languages, measures, units, measurements, warnings } = customers;
  const messages = { errors, forms, phoneOrder, catalog, studio, orders, customers: { form, languages, measures, units, measurements, warnings } };
  return (
    <NextIntlClientProvider messages={messages}>
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
        >
          {t('skipToContent')}
        </a>
        {children}
      </div>
    </NextIntlClientProvider>
  );
}
