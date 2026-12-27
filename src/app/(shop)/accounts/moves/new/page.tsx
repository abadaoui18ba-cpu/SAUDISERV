import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { MoveFields } from '@/components/modules/books/MoveFields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsBooks } from '@/domain/modules/books/access';
import { moveForm } from '@/server/modules/books/boxes';
import { requireModule } from '@/server/viewer';
import { moveAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('books'))('move.title') };
}

/** Cash taken to the bank, or from it; what the owner took for themselves, or put in. */
export default async function NewMovePage() {
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const [{ today, boxes }, t] = await Promise.all([moveForm(viewer), getTranslations('books')]);
  return (
    <>
      <BackLink href="/accounts?tab=boxes" label={t('tabs.boxes')} />
      <PageHeader title={t('move.title')} />
      <Card className="max-w-[720px]">
        <ActionForm action={moveAction}>
          <MoveFields drawers={boxes.drawers} bank={boxes.bank} cash={boxes.cash} today={today} first="deposit" />
        </ActionForm>
      </Card>
    </>
  );
}
