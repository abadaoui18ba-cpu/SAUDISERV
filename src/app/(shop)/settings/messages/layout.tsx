import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

/** The message editor and switches run in the browser: they get the messages' texts. */
export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const { errors, forms, customerMessages } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, customerMessages }}>{children}</NextIntlClientProvider>;
}
