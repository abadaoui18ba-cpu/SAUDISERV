import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { FormGroup as Group } from '@/components/admin/FormGroup';
import { PackTable } from '@/components/admin/PackTable';
import { DoneNote } from '@/components/admin/parts';
import { doneOf } from '@/components/admin/text';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { guideLink } from '@/domain/guide';
import { formatSaudiMobile } from '@/domain/phone';
import { ibanGroups } from '@/domain/iban';
import { BANK_TEXT_MAX } from '@/domain/subscription';
import { formatDateTime } from '@/i18n/format';
import { shopsPerPack } from '@/server/admin/shops';
import { requireAdmin } from '@/server/admins';
import { env } from '@/server/env';
import { listPacks, subscriptionSettings, subscriptionSettingsChangedAt } from '@/server/subscription';
import { subscriptionSettingsAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.settings'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/**
 * What shops see on their subscription page (decisions 296 and 312 to 314): Khayt's plans, each
 * opening on its page, and the bank account and contact. What is left empty doesn't show there,
 * and the shop is asked to write instead: nothing is made up. And the film of Khayt's guide
 * (decision 509), which everyone sees once its link is here.
 */
export default async function AdminSubscriptionPage({ searchParams }: { searchParams: Promise<{ done?: Param }> }) {
  await requireAdmin();
  const [t, tp, locale, settings, changedAt, packs, shops, search] = await Promise.all([
    getTranslations('admin.settings'),
    getTranslations('admin.packs'),
    getLocale(),
    subscriptionSettings(),
    subscriptionSettingsChangedAt(),
    listPacks('all'),
    shopsPerPack(),
    searchParams,
  ]);
  const support = env().SUPPORT_EMAIL;

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      <DoneNote done={doneOf(one(search.done))} />
      <Card
        id="plans"
        title={tp('title')}
        titleId="admin-plans"
        actions={
          <ButtonLink href="/admin/subscription/plans/new" variant="primary" size="sm">
            <Icon name="plus" size={16} />
            {tp('new')}
          </ButtonLink>
        }
      >
        <p className="m-0 text-[13.5px] text-muted">{tp('lead')}</p>
        {packs.length ? <PackTable packs={packs} shops={shops} label={tp('list')} /> : <p className="m-0">{tp('empty')}</p>}
      </Card>
      <Card id="details" title={t('details')} titleId="admin-settings">
        <ActionForm action={subscriptionSettingsAction} className="flex flex-col gap-5">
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
          <Group title={t('video')} lead={t('videoLead')}>
            <TextField
              name="guideVideo"
              label={t('guideVideo')}
              hint={t('guideVideoHint')}
              inputMode="url"
              dir="ltr"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={300}
              defaultValue={settings.guideVideo ? guideLink(settings.guideVideo) : ''}
              className="wide:col-span-2"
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
