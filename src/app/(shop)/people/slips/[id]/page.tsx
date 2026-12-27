import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { SlipLines } from '@/components/modules/team/SlipLines';
import { dateText, monthText, nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PageHeader } from '@/components/ui/PageHeader';
import { PrintButton } from '@/components/ui/PrintButton';
import { runsPeople } from '@/domain/modules/team/access';
import { MONTH_DAYS } from '@/domain/modules/team/pay';
import { formatDateTime, formatMoney } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { payslipPage } from '@/server/modules/team/pay';
import { requireModule } from '@/server/viewer';
import { undoWageAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('slip.title') };
}

/** A payslip as it was agreed to: what the person sees on their phone too, and what is printed for those who ask. */
export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [slip, locale, t] = await Promise.all([payslipPage(viewer, (await params).id), getLocale(), getTranslations('people')]);
  if (!slip) notFound();
  return (
    <>
      <div className="print:hidden"><BackLink href={`/people?tab=pay&month=${slip.month}`} label={t('tabs.pay')} /></div>
      <PageHeader title={`${t('slip.title')}: ${monthText(slip.month, locale)}`} subtitle={`${localName(locale, slip.shopAr, slip.shopEn)} · ${localName(locale, slip.branchAr, slip.branchEn)}`} actions={<PrintButton label={t('slip.print')} />} />
      <div className="grid items-start gap-4 wide:grid-cols-2 print:grid-cols-1">
        <Card title={nameOf(slip, locale)} titleId="slip-name" actions={slip.paidOn ? <Chip tone="good">{t('pay.paidOn', { date: dateText(slip.paidOn, locale) })}</Chip> : <Chip tone="late">{t('pay.unpaid')}</Chip>}>
          <SlipLines slip={slip} locale={locale} t={t} />
          {slip.paidOn ? (
            <ActionForm action={undoWageAction.bind(null, slip.id)} className="flex flex-col items-start gap-2 print:hidden">
              <FormMessage />
              <SubmitButton variant="quiet" size="sm" label={t('pay.undoWageOf', { name: nameOf(slip, locale) })}>{t('pay.undoWage')}</SubmitButton>
            </ActionForm>
          ) : null}
        </Card>
        <Card>
          <DefinitionList
            items={[
              ...(slip.idNumber ? [{ key: 'id', term: t('person.id'), value: ltr(slip.idNumber) }] : []), ...(slip.joinedOn ? [{ key: 'joined', term: t('person.joined'), value: dateText(slip.joinedOn, locale) }] : []),
              ...(slip.days !== MONTH_DAYS ? [{ key: 'days', term: t('slip.title'), value: t(slip.days < MONTH_DAYS ? 'slip.part' : 'slip.more', { days: t('days', { count: slip.days }) }) }] : []),
              { key: 'shop', term: t('slip.shop'), value: slip.shopInsurance ? formatMoney(slip.shopInsurance, locale) : '—' },
            ]}
          />
          {slip.kind === 'piece' ? <p className="m-0 text-[12.5px] text-muted">{t('slip.counted', { from: formatDateTime(slip.countedFrom, locale), to: formatDateTime(slip.countedTo, locale) })}</p> : null}
        </Card>
      </div>
    </>
  );
}
