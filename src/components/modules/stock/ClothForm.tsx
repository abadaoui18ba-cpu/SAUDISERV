import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { colourName } from '@/components/studio/text';
import { CLOTHS, COLOURS, PATTERNS } from '@/domain/catalog';
import { CLOTH_NAME_MAX, CLOTH_TEXT_MAX } from '@/domain/modules/stock/cloth';
import type { ClothInput } from '@/server/modules/stock/cloths';

const NEW: ClothInput = { nameAr: '', nameEn: '', origin: '', supplier: '', cloth: '', colour: '', pattern: '', rollMetres: '', minMetres: '', active: true };

/** A cloth of the shop's list: a new one, or `value` to change. */
export async function ClothForm({ action, value }: { action: FormAction; value: ClothInput | null }) {
  const [t, tc] = await Promise.all([getTranslations('stock.form'), getTranslations('catalog')]);
  const v = value ?? NEW;
  const none = { value: '', label: t('noStudio') };
  // A colour the shop brought itself has no name in the studio's list.
  const colours: string[] = [...COLOURS.map((c) => c.code as string), ...(v.colour && !COLOURS.some((c) => c.code === v.colour) ? [v.colour] : [])];
  const metres = { inputMode: 'decimal', dir: 'ltr', autoComplete: 'off', maxLength: 8 } as const;
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 wide:grid-cols-2">
        <TextField name="nameAr" label={t('nameAr')} hint={t('nameArHint')} defaultValue={v.nameAr} dir="auto" maxLength={CLOTH_NAME_MAX} autoComplete="off" />
        <TextField name="nameEn" label={t('nameEn')} optional defaultValue={v.nameEn} dir="auto" maxLength={CLOTH_NAME_MAX} autoComplete="off" />
        <TextField name="origin" label={t('origin')} optional hint={t('originHint')} defaultValue={v.origin} dir="auto" maxLength={CLOTH_TEXT_MAX} autoComplete="off" />
        <TextField name="supplier" label={t('supplier')} optional defaultValue={v.supplier} dir="auto" maxLength={CLOTH_TEXT_MAX} autoComplete="off" />
      </div>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="p-0 text-[15px] font-bold">{t('studio')}</legend>
        <p className="m-0 text-muted">{t('studioHint')}</p>
        <div className="grid gap-4 wide:grid-cols-3">
          <SelectField name="cloth" label={t('kind')} defaultValue={v.cloth} options={[none, ...CLOTHS.map((c) => ({ value: c, label: tc(`cloths.${c}`) }))]} />
          <SelectField name="colour" label={t('colour')} defaultValue={v.colour} options={[none, ...colours.map((c) => ({ value: c, label: colourName(tc, c) }))]} />
          <SelectField name="pattern" label={t('pattern')} defaultValue={v.pattern} options={[none, ...PATTERNS.map((p) => ({ value: p, label: tc(`patterns.${p}`) }))]} />
        </div>
      </fieldset>
      <div className="grid gap-4 wide:grid-cols-2">
        <TextField name="rollMetres" label={t('rollMetres')} optional hint={t('rollMetresHint')} defaultValue={v.rollMetres} {...metres} />
        <TextField name="minMetres" label={t('minMetres')} optional hint={t('minMetresHint')} defaultValue={v.minMetres} {...metres} />
      </div>
      {value ? <CheckboxField name="active" label={t('active')} defaultChecked={v.active} /> : null}
      <FormMessage />
      <SubmitButton className="self-start">{t(value ? 'save' : 'add')}</SubmitButton>
    </ActionForm>
  );
}
