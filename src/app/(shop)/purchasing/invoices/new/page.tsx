import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { BillFields } from '@/components/modules/buy/BillFields';
import { creditText, nameOf } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { COVER, FOCUS } from '@/components/forms/cover';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { billForm } from '@/server/modules/buy/bills';
import { supplierList } from '@/server/modules/buy/suppliers';
import { requireModule } from '@/server/viewer';
import { saveBillAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('bills.new') };
}

type Search = Partial<Record<'supplier' | 'receipt' | 'order' | 'kind' | 'credits', string | string[]>>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : null);

/** An invoice or a credit note from a supplier's paper: who it is from first, then what it says. */
export default async function NewBillPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const search = await searchParams;
  const [locale, t, supplierId, order] = [await getLocale(), await getTranslations('buy'), one(search.supplier), one(search.order)];
  if (!supplierId) {
    const suppliers = await supplierList(viewer);
    return (
      <>
        <BackLink href="/purchasing?tab=bills" label={t('tabs.bills')} />
        <PageHeader title={t('bills.new')} subtitle={t('bill.whose')} />
        {suppliers.length ? (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3 p-0">
            {suppliers.map((s) => (
              <li key={s.id} className={`relative flex min-h-14 flex-col justify-center rounded-card border border-line bg-surface px-4 py-3 hover:border-ink ${FOCUS}`}>
                <Link href={`/purchasing/invoices/new?supplier=${s.id}`} prefetch={false} className="font-semibold text-inherit no-underline">
                  <span className={COVER} aria-hidden="true" />
                  {nameOf(s, locale)}
                </Link>
                <span className="text-[12.5px] text-muted">{creditText(t, s.creditDays)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <p className="m-0">{t('suppliers.empty')}</p>
            <ButtonLink href="/purchasing/suppliers/new" variant="primary" className="self-start">
              {t('suppliers.new')}
            </ButtonLink>
          </Card>
        )}
      </>
    );
  }
  const form = await billForm(viewer, { supplierId });
  if (!form) notFound();
  const kind = search.kind === 'credit' ? 'credit' : 'invoice';
  return (
    <>
      <BackLink href={order ? `/purchasing/orders/${Number(order) || ''}` : '/purchasing?tab=bills'} label={order ? t('tabs.orders') : t('tabs.bills')} />
      <PageHeader title={t(kind === 'credit' ? 'bill.newCredit' : 'bills.new')} subtitle={[nameOf(form.supplier, locale), creditText(t, form.supplier.creditDays)].join(' · ')} />
      <Card>
        <ActionForm action={saveBillAction.bind(null, null, form.supplier.id)} className="flex flex-col gap-4">
          <BillFields form={form} kind={kind} receipt={one(search.receipt)} creditsId={one(search.credits)} order={order && /^\d{1,9}$/.test(order) ? Number(order) : null} />
        </ActionForm>
      </Card>
    </>
  );
}
