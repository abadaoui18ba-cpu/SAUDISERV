import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { sellsProducts } from '@/domain/modules/retail/access';
import { requireModule } from '@/server/viewer';

/** The products (docs/modules-architecture.md): only where the section works in the shop. Each page checks again. */
export default async function ProductsLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const { errors, forms, retail } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, retail: { fields: retail.fields } }}>{children}</NextIntlClientProvider>;
}
