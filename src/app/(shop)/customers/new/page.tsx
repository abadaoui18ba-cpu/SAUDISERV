import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { normalizeSaudiMobile, formatSaudiMobile } from '@/domain/phone';
import { NAME_MAX } from '@/domain/shop';
import { listBranches } from '@/server/branches';
import { requireSection } from '@/server/viewer';
import { saveCustomerAction } from '../actions';
import { CustomerForm } from '../CustomerForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('new') };
}

type Props = { searchParams: Promise<{ mobile?: string | string[]; name?: string | string[] }> };

/** A new customer, often with the number, or the name, just typed at the counter. */
export default async function NewCustomerPage({ searchParams }: Props) {
  const viewer = await requireSection('customers');
  const typed = await searchParams;
  const mobile = typeof typed.mobile === 'string' ? normalizeSaudiMobile(typed.mobile) : null;
  const name = typeof typed.name === 'string' ? typed.name.trim().slice(0, NAME_MAX) : '';
  const [t, branches] = await Promise.all([getTranslations('customers'), listBranches(viewer)]);
  return (
    <>
      <BackLink href="/customers" label={t('back')} />
      <Card title={t('new')}>
        <CustomerForm
          action={saveCustomerAction.bind(null, null)}
          branches={branches}
          homeBranchId={viewer.branchId}
          name={name || undefined}
          mobile={mobile ? formatSaudiMobile(mobile) : undefined}
          cancelHref="/customers"
        />
      </Card>
    </>
  );
}
