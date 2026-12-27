import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { sendsReach } from '@/domain/modules/reach/access';
import { requireModule } from '@/server/viewer';

/** The shop's marketing (docs/modules-architecture.md): the owner's, and what the front desk sends and writes down of it. Each page checks again. */
export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('reach');
  if (!sendsReach(viewer.role)) notFound();
  const { errors, forms, reach } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, reach: { campaign: reach.campaign } }}>{children}</NextIntlClientProvider>;
}
