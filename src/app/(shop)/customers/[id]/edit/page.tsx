import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { listBranches } from '@/server/branches';
import { getCustomer } from '@/server/customers';
import { requireSection } from '@/server/viewer';
import { saveCustomerAction } from '../../actions';
import { CustomerForm } from '../../CustomerForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('page.edit') };
}

type Props = { params: Promise<{ id: string }> };

export default async function EditCustomerPage({ params }: Props) {
  const viewer = await requireSection('customers');
  const { id } = await params;
  const [customer, branches, t] = await Promise.all([getCustomer(viewer, id), listBranches(viewer), getTranslations('customers')]);
  if (!customer) notFound();
  const back = `/customers/${customer.id}`;
  return (
    <>
      <BackLink href={back} label={customer.name} />
      <Card title={t('form.title')}>
        <CustomerForm action={saveCustomerAction.bind(null, customer.id)} customer={customer} branches={branches} cancelHref={back} />
      </Card>
    </>
  );
}
