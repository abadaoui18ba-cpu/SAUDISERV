import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { ButtonLink } from '@/components/ui/Button';
import { RELATIONS, type Relation } from '@/domain/customer';
import { NAME_MAX } from '@/domain/shop';

/** A person the customer orders for: their name, how they are related, and their birth year. */
export async function ProfileForm({
  action,
  profile,
  cancelHref,
}: {
  action: FormAction;
  profile?: { name: string; relation: Relation; birthYear: number | null };
  cancelHref: string;
}) {
  const t = await getTranslations();
  return (
    <ActionForm action={action} className="grid gap-4 wide:grid-cols-2">
      <TextField name="name" label={t('customers.profile.name')} dir="auto" maxLength={NAME_MAX} autoComplete="off" defaultValue={profile?.name} />
      <SelectField
        name="relation"
        label={t('customers.profile.relation')}
        options={RELATIONS.map((r) => ({ value: r, label: t(`customers.relations.${r}`) }))}
        defaultValue={profile?.relation ?? 'son'}
      />
      <TextField
        name="birthYear"
        label={t('customers.profile.birthYear')}
        hint={t('customers.profile.birthYearHint')}
        inputMode="numeric"
        dir="ltr"
        maxLength={4}
        autoComplete="off"
        placeholder="2014"
        defaultValue={profile?.birthYear ? String(profile.birthYear) : ''}
        optional
      />
      <div className="flex flex-col gap-3 wide:col-span-2">
        <FormMessage />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>{t('customers.profile.save')}</SubmitButton>
          <ButtonLink href={cancelHref}>{t('forms.cancel')}</ButtonLink>
        </div>
      </div>
    </ActionForm>
  );
}
