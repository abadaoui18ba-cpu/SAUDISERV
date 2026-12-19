import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { getCustomer } from '@/server/customers';
import { isolate } from '@/i18n/text';
import { requireSection } from '@/server/viewer';
import { saveProfileAction } from '../../../actions';
import { ProfileForm } from '../../../ProfileForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('measurements.addPerson') };
}

type Props = { params: Promise<{ id: string }> };

/** A son, a father, or a company's standard size, with their own measurements. */
export default async function NewProfilePage({ params }: Props) {
  const viewer = await requireSection('customers');
  const { id } = await params;
  const [customer, t] = await Promise.all([getCustomer(viewer, id), getTranslations('customers')]);
  if (!customer) notFound();
  const back = `/customers/${customer.id}`;
  return (
    <>
      <BackLink href={back} label={customer.name} />
      <Card title={t('profile.addTitle', { name: isolate(customer.name) })}>
        <ProfileForm action={saveProfileAction.bind(null, customer.id, null)} cancelHref={back} />
      </Card>
    </>
  );
}
