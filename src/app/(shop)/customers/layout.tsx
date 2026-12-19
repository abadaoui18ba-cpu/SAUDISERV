import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';

/**
 * Every customer screen under one heading, as in the prototype. The measurement form and the
 * quick check run in the browser: they get the texts they show.
 */
export default async function CustomersLayout({ children }: { children: ReactNode }) {
  const [{ errors, forms, customers }, t] = await Promise.all([getMessages(), getTranslations('customers')]);
  const { measures, units, sources, measurements, warnings, quick } = customers;
  return (
    <NextIntlClientProvider messages={{ errors, forms, customers: { measures, units, sources, measurements, warnings, quick } }}>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          <ButtonLink href="/customers/new" variant="primary">
            <Icon name="plus" />
            {t('new')}
          </ButtonLink>
        }
      />
      {children}
    </NextIntlClientProvider>
  );
}
