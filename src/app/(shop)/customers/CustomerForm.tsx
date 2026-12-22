import { getLocale, getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, RadioCards, SelectField, SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { ButtonLink } from '@/components/ui/Button';
import { ADDRESS_MAX, CHANNELS, NOTES_MAX, PO_MAX } from '@/domain/customer';
import { formatSaudiMobile } from '@/domain/phone';
import { NAME_MAX } from '@/domain/shop';
import { LOCALES } from '@/i18n/config';
import { formatDate } from '@/i18n/format';
import { localName } from '@/i18n/text';
import type { BranchRow } from '@/server/branches';
import type { CustomerView } from '@/server/customers';

/**
 * A customer's details: name, number, branch, how the shop reaches them, consent,
 * preferences, and a company's invoice numbers.
 */
export async function CustomerForm({
  action,
  customer,
  branches,
  homeBranchId,
  name,
  mobile,
  cancelHref,
}: {
  action: FormAction;
  customer?: CustomerView;
  branches: BranchRow[];
  /** For a new customer: the branch of the person at the counter, when it is a showroom. */
  homeBranchId?: string;
  /** For a new customer: the name, or the number, typed at the counter. */
  name?: string;
  mobile?: string;
  cancelHref: string;
}) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const showrooms = branches
    .filter((b) => (b.active && b.kind === 'showroom') || b.id === customer?.homeBranchId)
    .map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }));
  const branch = customer?.homeBranchId ?? (showrooms.some((b) => b.value === homeBranchId) ? homeBranchId : showrooms[0]?.value);
  const consentHint = customer?.marketingConsentAt
    ? `${t('customers.form.marketingHint')} ${t(customer.marketingConsent ? 'customers.page.given' : 'customers.page.notGiven')}: ${formatDate(customer.marketingConsentAt, locale)}.`
    : t('customers.form.marketingHint');

  return (
    <ActionForm action={action} className="grid gap-4 wide:grid-cols-2">
      <TextField name="name" label={t('customers.form.name')} hint={t('customers.form.nameHint')} dir="auto" maxLength={NAME_MAX} defaultValue={customer?.name ?? name} />
      <TextField
        name="mobile"
        label={t('customers.form.mobile')}
        type="tel"
        inputMode="tel"
        dir="ltr"
        placeholder="05X XXX XXXX"
        defaultValue={customer?.mobile ? formatSaudiMobile(customer.mobile) : mobile}
        hint={t('customers.form.mobileHint')}
        optional
      />
      <SelectField name="homeBranchId" label={t('customers.form.homeBranch')} options={showrooms} defaultValue={branch} />
      <div className="wide:col-span-2">
        <RadioCards
          name="channel"
          legend={t('customers.form.channel')}
          options={CHANNELS.map((c) => ({ value: c, label: t(`customers.channels.${c}`) }))}
          // Without a number the customer has the printed receipt, whatever was chosen (contactRules): a number added now starts on WhatsApp.
          defaultValue={customer?.mobile ? customer.channel : 'whatsapp'}
        />
      </div>
      <div className="wide:col-span-2">
        <RadioCards
          name="language"
          legend={t('customers.form.language')}
          hint={t('customers.form.languageHint')}
          options={LOCALES.map((l) => ({ value: l, label: t(`customers.languages.${l}`) }))}
          defaultValue={customer?.language ?? 'ar'}
        />
      </div>
      <CheckboxField name="marketingConsent" label={t('customers.form.marketing')} hint={consentHint} defaultChecked={customer?.marketingConsent} />
      <CheckboxField name="vip" label={t('customers.form.vip')} defaultChecked={customer?.vip} />
      <TextArea
        name="notes"
        label={t('customers.form.notes')}
        hint={t('customers.form.notesHint')}
        dir="auto"
        rows={3}
        maxLength={NOTES_MAX}
        defaultValue={customer?.notes}
        optional
        className="wide:col-span-2"
      />
      <div className="wide:col-span-2">
        <CheckboxField name="isCompany" label={t('customers.form.company')} hint={t('customers.form.companyHint')} defaultChecked={customer?.isCompany} />
      </div>
      <div className="k-company">
        <TextField
          name="vatNumber"
          label={t('customers.form.vatNumber')}
          inputMode="numeric"
          dir="ltr"
          maxLength={20}
          placeholder="3XXXXXXXXXXXXX3"
          defaultValue={customer?.vatNumber}
          optional
        />
        <TextField name="poNumber" label={t('customers.form.poNumber')} dir="ltr" maxLength={PO_MAX} defaultValue={customer?.poNumber} optional />
        <TextArea
          name="address"
          label={t('customers.form.address')}
          hint={t('customers.form.addressHint')}
          dir="auto"
          rows={2}
          maxLength={ADDRESS_MAX}
          defaultValue={customer?.address}
          optional
          className="wide:col-span-2"
        />
      </div>
      <div className="flex flex-col gap-3 wide:col-span-2">
        <FormMessage />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>{t('customers.form.save')}</SubmitButton>
          <ButtonLink href={cancelHref}>{t('forms.cancel')}</ButtonLink>
        </div>
      </div>
    </ActionForm>
  );
}
