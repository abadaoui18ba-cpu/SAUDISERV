import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, RadioCards, SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { SUPPLY_UNITS } from '@/domain/modules/stock/amounts';
import { CLOTH_NAME_MAX } from '@/domain/modules/stock/cloth';
import type { SupplyInput } from '@/server/modules/stock/supplies';

const NEW: SupplyInput = { nameAr: '', nameEn: '', unit: 'piece', perThobe: '', min: '', first: '', active: true };

/** A supply: a new one with what there is of it, or `value` to change. What it is counted in stays. */
export async function SupplyForm({ action, value }: { action: FormAction; value: SupplyInput | null }) {
  const t = await getTranslations('stock.supplies');
  const v = value ?? NEW;
  const quantity = { inputMode: 'decimal', dir: 'ltr', autoComplete: 'off', maxLength: 12 } as const;
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 wide:grid-cols-2">
        <TextField name="nameAr" label={t('nameAr')} hint={t('nameArHint')} defaultValue={v.nameAr} dir="auto" maxLength={CLOTH_NAME_MAX} autoComplete="off" />
        <TextField name="nameEn" label={t('nameEn')} optional defaultValue={v.nameEn} dir="auto" maxLength={CLOTH_NAME_MAX} autoComplete="off" />
      </div>
      {value ? null : <RadioCards name="unit" legend={t('unit')} defaultValue={v.unit} options={SUPPLY_UNITS.map((u) => ({ value: u, label: t('units', { unit: u }) }))} />}
      <div className="grid gap-4 wide:grid-cols-3">
        {value ? null : <TextField name="first" label={t('first')} optional {...quantity} />}
        <TextField name="perThobe" label={t('perThobe')} optional hint={t('perThobeHint')} defaultValue={v.perThobe} {...quantity} />
        <TextField name="min" label={t('min')} optional hint={t('minHint')} defaultValue={v.min} {...quantity} />
      </div>
      {value ? <CheckboxField name="active" label={t('active')} hint={t('activeHint')} defaultChecked={v.active} /> : null}
      <FormMessage />
      <SubmitButton variant={value ? 'secondary' : 'primary'} className="self-start">
        {t(value ? 'save' : 'add')}
      </SubmitButton>
    </ActionForm>
  );
}
