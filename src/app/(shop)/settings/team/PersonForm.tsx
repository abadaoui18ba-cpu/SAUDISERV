import { getLocale, getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { ButtonLink } from '@/components/ui/Button';
import { formatSaudiMobile } from '@/domain/phone';
import { hasDailyCapacity, ROLES } from '@/domain/roles';
import { NAME_MAX } from '@/domain/shop';
import { localName } from '@/i18n/text';
import type { BranchRow } from '@/server/branches';
import type { TeamRow } from '@/server/team';

/** Adding or changing a person: name, number, role, branch, and capacity for workshop roles. */
export async function PersonForm({ action, person, branches }: { action: FormAction; person?: TeamRow; branches: BranchRow[] }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const roles = ROLES.map((r) => ({
    value: r,
    label: t(`roles.${r}`),
    data: hasDailyCapacity(r) ? ({ 'data-workshop': '' } as const) : undefined,
  }));
  const places = branches
    .filter((b) => b.active || b.id === person?.branchId)
    .map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }));

  return (
    <ActionForm action={action} className="grid gap-4 wide:grid-cols-2">
      <TextField name="nameAr" label={t('team.form.nameAr')} lang="ar" dir="rtl" maxLength={NAME_MAX} defaultValue={person?.nameAr} />
      <TextField name="nameEn" label={t('team.form.nameEn')} lang="en" dir="ltr" maxLength={NAME_MAX} defaultValue={person?.nameEn} optional />
      <TextField
        name="mobile"
        label={t('team.form.mobile')}
        type="tel"
        inputMode="tel"
        dir="ltr"
        placeholder="05X XXX XXXX"
        defaultValue={person?.mobile ? formatSaudiMobile(person.mobile) : ''}
        hint={person?.access === 'joined' ? t('team.form.mobileChange') : t('team.form.mobileHint')}
        optional
      />
      <SelectField name="role" label={t('team.form.role')} options={roles} defaultValue={person?.role ?? 'reception'} />
      <SelectField name="branchId" label={t('team.form.branch')} options={places} defaultValue={person?.branchId ?? places[0]?.value} />
      <div className="k-capacity">
        <TextField
          name="dailyCapacity"
          label={t('team.form.capacity')}
          inputMode="numeric"
          dir="ltr"
          maxLength={3}
          defaultValue={person?.dailyCapacity?.toString()}
          hint={t('team.form.capacityHint')}
          optional
        />
      </div>
      {person ? (
        <div className="wide:col-span-2">
          <CheckboxField name="active" label={t('team.form.active')} defaultChecked={person.active} />
        </div>
      ) : null}
      <div className="flex flex-col gap-3 wide:col-span-2">
        <FormMessage />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>{t('forms.save')}</SubmitButton>
          <ButtonLink href="/settings/team">{t('forms.cancel')}</ButtonLink>
        </div>
      </div>
    </ActionForm>
  );
}
