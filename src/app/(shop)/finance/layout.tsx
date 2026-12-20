import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

/** The cash close's form runs in the browser: it gets the finance texts. */
export default async function FinanceLayout({ children }: { children: ReactNode }) {
  const { errors, forms, finance } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, finance }}>{children}</NextIntlClientProvider>;
}
