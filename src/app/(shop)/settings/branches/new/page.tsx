import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { requireSection } from '@/server/viewer';
import { saveBranchAction } from '../../actions';
import { BranchForm } from '../BranchForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('branches'))('add') };
}

export default async function NewBranchPage() {
  await requireSection('settings');
  const t = await getTranslations('branches');
  return (
    <>
      <BackLink href="/settings/branches" label={t('backToBranches')} />
      <Card title={t('add')}>
        <BranchForm action={saveBranchAction.bind(null, null)} />
      </Card>
    </>
  );
}
