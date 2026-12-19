import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { localName } from '@/i18n/text';
import { getBranch } from '@/server/branches';
import { requireSection } from '@/server/viewer';
import { saveBranchAction } from '../../actions';
import { BranchForm } from '../BranchForm';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const viewer = await requireSection('settings');
  const branch = await getBranch(viewer, (await params).id);
  return { title: branch ? localName(await getLocale(), branch.nameAr, branch.nameEn) : (await getTranslations('branches'))('edit') };
}

export default async function BranchPage({ params }: Props) {
  const viewer = await requireSection('settings');
  const [branch, t, locale] = await Promise.all([getBranch(viewer, (await params).id), getTranslations('branches'), getLocale()]);
  if (!branch) notFound();
  return (
    <>
      <BackLink href="/settings/branches" label={t('backToBranches')} />
      <Card title={localName(locale, branch.nameAr, branch.nameEn)}>
        <BranchForm action={saveBranchAction.bind(null, branch.id)} branch={branch} />
      </Card>
    </>
  );
}
