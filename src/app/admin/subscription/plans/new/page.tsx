import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PackForm } from '@/components/admin/PackForm';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { requireAdmin } from '@/server/admins';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.packs.form'))('newTitle') };
}

/** A new plan (decisions 312 and 313): Khayt's team names it, prices it and says what it covers. */
export default async function NewPackPage() {
  await requireAdmin();
  const t = await getTranslations('admin.packs');
  return (
    <>
      <BackLink href="/admin/subscription" label={t('back')} />
      <PageHeader title={t('form.newTitle')} subtitle={t('lead')} />
      <Card>
        <PackForm pack={null} />
      </Card>
    </>
  );
}
