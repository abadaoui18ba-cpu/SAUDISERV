import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/Card';
import { BackLink } from '@/components/ui/BackLink';
import { listBranches } from '@/server/branches';
import { requireSection } from '@/server/viewer';
import { savePersonAction } from '../../actions';
import { PersonForm } from '../PersonForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('team'))('add') };
}

export default async function NewPersonPage() {
  const viewer = await requireSection('settings');
  const [t, branches] = await Promise.all([getTranslations('team'), listBranches(viewer)]);
  return (
    <>
      <BackLink href="/settings/team" label={t('backToTeam')} />
      <Card title={t('add')}>
        <PersonForm action={savePersonAction.bind(null, null)} branches={branches} />
      </Card>
    </>
  );
}
