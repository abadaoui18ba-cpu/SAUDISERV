import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { getCustomer } from '@/server/customers';
import { isolate } from '@/i18n/text';
import { requireSection } from '@/server/viewer';
import { removeProfileAction, saveProfileAction } from '../../../actions';
import { ProfileForm } from '../../../ProfileForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('title') };
}

type Props = { params: Promise<{ id: string; profileId: string }> };

/** A person's details; one added by mistake can be removed while they have no measurements. */
export default async function ProfilePage({ params }: Props) {
  const viewer = await requireSection('customers');
  const { id, profileId } = await params;
  const [customer, t] = await Promise.all([getCustomer(viewer, id), getTranslations('customers')]);
  const profile = customer?.profiles.find((p) => p.id === profileId);
  if (!customer || !profile) notFound();
  const back = `/customers/${customer.id}?p=${profile.id}`;
  return (
    <>
      <BackLink href={back} label={customer.name} />
      <Card title={t('profile.editTitle', { name: isolate(profile.name) })}>
        <ProfileForm action={saveProfileAction.bind(null, customer.id, profile.id)} profile={profile} cancelHref={back} />
      </Card>
      {profile.sets.length === 0 ? (
        <Card title={t('profile.remove')}>
          <ActionForm action={removeProfileAction.bind(null, customer.id, profile.id)} className="flex flex-col gap-3">
            <p className="m-0 text-muted">{t('profile.removeHint')}</p>
            <FormMessage />
            <SubmitButton variant="danger" className="self-start">
              {t('profile.remove')}
            </SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
