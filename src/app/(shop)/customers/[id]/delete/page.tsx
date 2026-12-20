import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { canManageShop } from '@/domain/roles';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { customerDeletion, getCustomer } from '@/server/customers';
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
  const [customer, deletion, t, locale] = await Promise.all([getCustomer(viewer, id), customerDeletion(viewer, id), getTranslations(), getLocale()]);
  if (!customer || !deletion) notFound();
  const back = `/customers/${customer.id}`;
  // Open orders and money still owed keep the customer's details, so nothing is offered.
  if (deletion.open || deletion.owed) {
    return (
      <>
        <BackLink href={back} label={customer.name} />
        <Card title={t('customers.delete.title', { name: isolate(customer.name) })}>
          <Note>
            {deletion.open
              ? t('customers.delete.open', { count: deletion.open })
              : t('customers.delete.owed', { amount: formatMoney(deletion.owed, locale) })}
          </Note>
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
          {deletion.orders ? <p className="m-0">{t('customers.delete.keepsOrders', { count: deletion.orders })}</p> : null}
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
