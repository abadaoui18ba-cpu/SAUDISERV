import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, RadioCards, SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { ButtonLink } from '@/components/ui/Button';
import { formatSaudiPhone } from '@/domain/phone';
import { NAME_MAX } from '@/domain/shop';
import type { BranchRow } from '@/server/branches';

/** A branch: its names, whether it is a showroom or a workshop, phone and address. */
export async function BranchForm({ action, branch }: { action: FormAction; branch?: BranchRow }) {
  const t = await getTranslations();
  return (
    <ActionForm action={action} className="grid gap-4 wide:grid-cols-2">
      <TextField name="nameAr" label={t('branches.form.nameAr')} lang="ar" dir="rtl" maxLength={NAME_MAX} defaultValue={branch?.nameAr} />
      <TextField name="nameEn" label={t('branches.form.nameEn')} lang="en" dir="ltr" maxLength={NAME_MAX} defaultValue={branch?.nameEn} optional />
      <div className="wide:col-span-2">
        <RadioCards
          name="kind"
          legend={t('branches.form.kind')}
          defaultValue={branch?.kind ?? 'showroom'}
          options={[
            { value: 'showroom', label: t('branches.kinds.showroom'), hint: t('branches.form.showroomHint') },
            { value: 'workshop', label: t('branches.kinds.workshop'), hint: t('branches.form.workshopHint') },
          ]}
        />
      </div>
      <TextField
        name="phone"
        label={t('branches.form.phone')}
        type="tel"
        inputMode="tel"
        dir="ltr"
        defaultValue={branch?.phone ? formatSaudiPhone(branch.phone) : ''}
        optional
      />
      <TextArea name="address" label={t('branches.form.address')} hint={t('branches.form.addressHint')} maxLength={200} defaultValue={branch?.address} optional />
      {branch ? (
        <div className="wide:col-span-2">
          <CheckboxField name="active" label={t('branches.form.active')} defaultChecked={branch.active} />
        </div>
      ) : null}
      <div className="flex flex-col gap-3 wide:col-span-2">
        <FormMessage />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>{t('forms.save')}</SubmitButton>
          <ButtonLink href="/settings/branches">{t('forms.cancel')}</ButtonLink>
        </div>
      </div>
    </ActionForm>
  );
}
