import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Note } from '@/components/ui/Note';
import { settings } from '@/server/modules/einv/units';
import { requireModule } from '@/server/viewer';

/** E-invoicing (docs/modules-architecture.md): only where the section works in the shop. Each page checks again. */
export default async function EinvLayout({ children }: { children: ReactNode }) {
  await requireModule('einv');
  const [{ errors, forms }, t] = await Promise.all([getMessages(), getTranslations('einv.trial')]);
  const { environment } = settings();
  return (
    <NextIntlClientProvider messages={{ errors, forms }}>
      {environment === 'production' ? null : <Note tone="info">{t(environment)}</Note>}
      {children}
    </NextIntlClientProvider>
  );
}
