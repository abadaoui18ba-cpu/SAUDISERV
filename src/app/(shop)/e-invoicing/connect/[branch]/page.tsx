import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { AddressFields } from '@/components/modules/einv/AddressFields';
import { UnitChip } from '@/components/modules/einv/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { canManageShop } from '@/domain/roles';
import { formatDate } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { connectView } from '@/server/modules/einv/units';
import { requireModule } from '@/server/viewer';
import { connectAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('einv'))('tabs.showrooms') };
}

/** Connects a showroom to ZATCA with the code from the Fatoora portal, or renews its certificate. */
export default async function ConnectPage({ params, searchParams }: { params: Promise<{ branch: string }>; searchParams: Promise<{ done?: string | string[] }> }) {
  const viewer = await requireModule('einv');
  if (!canManageShop(viewer.role)) notFound();
  const { branch } = await params;
  const [view, { done }, locale, t] = await Promise.all([connectView(viewer, branch), searchParams, getLocale(), getTranslations('einv')]);
  if (!view) notFound();
  const { shop, unit } = view;
  const name = isolate(localName(locale, view.nameAr, view.nameEn));
  const stop = shop.isDemo && view.environment !== 'sandbox' ? 'demo' : shop.vat !== 'registered' ? 'notVat' : null;
  return (
    <>
      <BackLink href="/e-invoicing?tab=showrooms" label={t('connect.back')} />
      <PageHeader title={t(unit ? 'connect.renewTitle' : 'connect.title', { branch: name })} />
      {unit && (done === 'connected' || done === 'renewed') ? (
        <Note tone="good" icon="check">
          <span role="status">{t(done === 'connected' ? 'connect.done' : 'connect.renewed')}</span>
        </Note>
      ) : null}
      {unit ? (
        <p className="m-0 flex flex-wrap items-center gap-2">
          <UnitChip state={view.state} t={t} />
          {t('units.since', { date: formatDate(unit.connectedAt, locale), until: formatDate(unit.expiresAt, locale) })}
        </p>
      ) : null}
      <Card
        title={t('connect.seller')}
        actions={
          <Link href="/settings/shop" className="font-semibold text-info underline underline-offset-[3px]">
            {t('connect.edit')}
          </Link>
        }
      >
        <p className="m-0 text-muted">{t('connect.sellerLead')}</p>
        <DefinitionList
          items={[
            { term: t('connect.name'), value: <bdi>{shop.nameAr}</bdi>, key: 'name' },
            { term: t('fix.vatNumber'), value: <bdi dir="ltr">{shop.vatNumber ?? '—'}</bdi>, key: 'vat' },
            { term: t('fix.crNumber'), value: <bdi dir="ltr">{shop.crNumber ?? '—'}</bdi>, key: 'cr' },
          ]}
        />
      </Card>
      {stop ? (
        <Note tone="late">{t(`connect.${stop}`)}</Note>
      ) : view.gaps.length ? (
        <Note tone="late">
          {view.gaps.map((g) => (
            <p key={g} className="m-0">
              {t(`connect.gaps.${g}`)}
            </p>
          ))}
        </Note>
      ) : (
        <Card title={t('connect.code')}>
          <ActionForm action={connectAction.bind(null, view.branchId)} className="flex flex-col gap-4">
            <AddressFields address={unit?.address ?? null} written={view.addressText} />
            <ol className="m-0 flex list-decimal flex-col gap-1 ps-5">
              {(['one', 'two', 'three'] as const).map((s) => (
                <li key={s}>{t(`connect.steps.${s}`)}</li>
              ))}
            </ol>
            <TextField name="otp" label={t('connect.otp')} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} className="max-w-60" />
            <p className="m-0 text-muted">
              {t('connect.wait')} {unit ? null : t('connect.after')}
            </p>
            <FormMessage />
            <SubmitButton className="self-start">{t(unit ? 'connect.submitRenew' : 'connect.submit')}</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
