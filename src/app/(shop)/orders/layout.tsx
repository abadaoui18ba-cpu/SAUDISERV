import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

/** The order screens' forms run in the browser: they get the order texts. */
export default async function OrdersLayout({ children }: { children: ReactNode }) {
  const { errors, forms, orders } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, orders }}>{children}</NextIntlClientProvider>;
}
