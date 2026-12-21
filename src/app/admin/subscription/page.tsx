import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { DoneNote } from '@/components/admin/parts';
import { doneOf } from '@/components/admin/text';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { priceInput } from '@/domain/catalog';
import { formatSaudiMobile } from '@/domain/phone';
import { BANK_TEXT_MAX, ibanGroups } from '@/domain/subscription';
import { formatDateTime } from '@/i18n/format';
import { requireAdmin } from '@/server/admins';
import { env } from '@/server/env';
import { subscriptionSettings, subscriptionSettingsChangedAt } from '@/server/subscription';
import { subscriptionSettingsAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.settings'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/**
 * Khayt's subscription settings (decision 296): the prices, the bank account and the contact that
 * shops see on their subscription page. What is left empty doesn't show there, and the shop is
 * asked to write instead: nothing is made up.
 */
export default async function AdminSubscriptionPage({ searchParams }: { searchParams: Promise<{ done?: Param }> }) {
  await requireAdmin();
  const [t, locale, settings, changedAt, search] = await Promise.all([
    getTranslations('admin.settings'),
    getLocale(),
    subscriptionSettings(),
    subscriptionSettingsChangedAt(),
    searchParams,
  ]);
  const support = env().SUPPORT_EMAIL;

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      <DoneNote done={doneOf(one(search.done))} />
      <Card>
        <ActionForm action={subscriptionSettingsAction} className="flex flex-col gap-5">
          <Group title={t('prices')} lead={t('pricesLead')}>
            <TextField name="monthPrice" label={t('monthPrice')} inputMode="decimal" dir="ltr" maxLength={12} defaultValue={settings.monthPrice === null ? '' : priceInput(settings.monthPrice)} optional />
            <TextField name="yearPrice" label={t('yearPrice')} inputMode="decimal" dir="ltr" maxLength={12} defaultValue={settings.yearPrice === null ? '' : priceInput(settings.yearPrice)} optional />
          </Group>
          <Group title={t('bank')} lead={t('bankLead')}>
            <TextField name="bankName" label={t('bankName')} maxLength={BANK_TEXT_MAX} dir="auto" defaultValue={settings.bankName} optional />
            <TextField name="accountName" label={t('accountName')} maxLength={BANK_TEXT_MAX} dir="auto" defaultValue={settings.accountName} optional />
            <TextField
              name="iban"
              label={t('iban')}
              hint={t('ibanHint')}
              dir="ltr"
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              defaultValue={settings.iban ? ibanGroups(settings.iban) : ''}
              className="wide:col-span-2"
              optional
            />
          </Group>
          <Group title={t('contact')} lead={t('contactLead')}>
            <TextField
              name="contactEmail"
              label={t('contactEmail')}
              hint={support ? t('contactEmailHint', { email: support }) : t('contactEmailNone')}
              type="email"
              inputMode="email"
              dir="ltr"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              defaultValue={settings.contactEmail}
              optional
            />
            <TextField
              name="whatsapp"
              label={t('whatsapp')}
              hint={t('whatsappHint')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              maxLength={20}
              defaultValue={settings.whatsapp ? formatSaudiMobile(settings.whatsapp) : ''}
              optional
            />
          </Group>
          <div className="flex flex-col gap-2">
            <FormMessage />
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton>{t('submit')}</SubmitButton>
              {changedAt ? <span className="text-[12.5px] text-muted">{t('changed', { date: formatDateTime(changedAt, locale) })}</span> : null}
            </div>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}

function Group({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 border-b border-line p-0 pb-5">
      <legend className="mb-1 p-0">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="block text-[13px] text-muted">{lead}</span>
      </legend>
      <div className="grid gap-3 wide:grid-cols-2">{children}</div>
    </fieldset>
  );
}
