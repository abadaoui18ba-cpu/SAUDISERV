import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { canManageShop } from '@/domain/roles';
import { isolate } from '@/i18n/text';
import { getCustomer } from '@/server/customers';
import { customerHasOrders } from '@/server/orders';
import { requireSection } from '@/server/viewer';
import { deleteCustomerAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('privacy.delete') };
}

type Props = { params: Promise<{ id: string }> };

/** Deleting a customer and their data on their request (PDPL). The owner's. */
export default async function DeleteCustomerPage({ params }: Props) {
  const viewer = await requireSection('customers');
  if (!canManageShop(viewer.role)) notFound();
  const { id } = await params;
  const [customer, t] = await Promise.all([getCustomer(viewer, id), getTranslations()]);
  if (!customer) notFound();
  const back = `/customers/${customer.id}`;
  if (await customerHasOrders(viewer, customer.id)) {
    return (
      <>
        <BackLink href={back} label={customer.name} />
        <Card title={t('customers.delete.title', { name: isolate(customer.name) })}>
          <Note>{t('customers.delete.hasOrders')}</Note>
        </Card>
      </>
    );
  }
  return (
    <>
      <BackLink href={back} label={customer.name} />
      <Card title={t('customers.delete.title', { name: isolate(customer.name) })}>
        <ActionForm action={deleteCustomerAction.bind(null, customer.id)} className="flex flex-col gap-3">
          <p className="m-0">{t('customers.delete.body')}</p>
          <p className="m-0 text-[12.5px] text-muted">{t('customers.delete.keeps')}</p>
          <CheckboxField name="confirm" label={t('customers.delete.confirm')} />
          <FormMessage />
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="danger">{t('customers.delete.submit')}</SubmitButton>
            <ButtonLink href={back}>{t('forms.cancel')}</ButtonLink>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}
