import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';

/**
 * Every studio screen under one heading, as in the prototype. The studio runs in the browser:
 * it gets the catalog's names, its own texts and the names of the measures.
 */
export default async function StudioLayout({ children }: { children: ReactNode }) {
  const [{ errors, forms, catalog, studio, customers }, t] = await Promise.all([getMessages(), getTranslations('studio')]);
  return (
    <NextIntlClientProvider messages={{ errors, forms, catalog, studio, customers: { measures: customers.measures } }}>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          <ButtonLink href="/studio#start" variant="primary">
            <Icon name="plus" />
            {t('newDesign')}
          </ButtonLink>
        }
      />
      {children}
    </NextIntlClientProvider>
  );
}
