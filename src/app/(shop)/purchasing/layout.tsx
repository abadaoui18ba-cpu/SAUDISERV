import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { receives } from '@/domain/modules/buy/access';
import { requireModule } from '@/server/viewer';

/** Purchasing (docs/modules-architecture.md): only where the section works in the shop. Each page checks again. */
export default async function PurchasingLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('buy');
  if (!receives(viewer.role)) notFound();
  const { errors, forms, buy } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, buy: { units: buy.units, unitNames: buy.unitNames, counted: buy.counted, reasons: buy.reasons, fields: buy.fields } }}>{children}</NextIntlClientProvider>;
}
