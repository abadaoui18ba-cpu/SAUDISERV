import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { runsPeople } from '@/domain/modules/team/access';
import { requireModule } from '@/server/viewer';

/** People and pay (docs/modules-architecture.md): the owner's alone, where the section works in the shop. Each page checks again. */
export default async function PeopleLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const { errors, forms, people } = await getMessages();
  return <NextIntlClientProvider messages={{ errors, forms, people: { pay: people.pay, hours: people.hours, advances: people.advances } }}>{children}</NextIntlClientProvider>;
}
