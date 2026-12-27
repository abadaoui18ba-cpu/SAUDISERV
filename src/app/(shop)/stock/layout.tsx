import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { seesStock } from '@/domain/modules/stock/access';
import { requireModule } from '@/server/viewer';

/** The stock (docs/modules-architecture.md): only where the section works in the shop. Each page checks again. */
export default async function StockLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('stock');
  if (!seesStock(viewer.role)) notFound();
  const { errors, forms, stock } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, stock: { fields: stock.fields } }}>{children}</NextIntlClientProvider>;
}
