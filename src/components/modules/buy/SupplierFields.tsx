import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import { SUPPLIER_MAX, type SupplierData } from '@/domain/modules/buy/supplier';

/** Who a supplier is and how it is paid. Only the name is needed; the VAT number says that its prices are before VAT. */
export function SupplierFields({ supplier: s, opening, next }: { supplier: SupplierData | null; /** What was owed before Khayt was never said */ opening: boolean; /** Where it goes on once it is saved */ next?: 'order' }) {
  const t = useTranslations('buy.fields');
  return (
    <>
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <TextField name="nameAr" label={t('supplierName')} defaultValue={s?.nameAr} dir="auto" autoComplete="off" maxLength={SUPPLIER_MAX.nameAr} />
        <TextField name="nameEn" label={t('supplierNameEn')} optional defaultValue={s?.nameEn} dir="ltr" autoComplete="off" maxLength={SUPPLIER_MAX.nameEn} />
        <TextField name="person" label={t('person')} optional defaultValue={s?.person} dir="auto" autoComplete="off" maxLength={SUPPLIER_MAX.person} />
        <TextField name="mobile" label={t('mobile')} optional hint={t('mobileHint')} defaultValue={s?.mobile} type="tel" inputMode="tel" dir="ltr" autoComplete="off" maxLength={20} />
        <TextField name="sells" label={t('sells')} optional hint={t('sellsHint')} defaultValue={s?.sells} dir="auto" autoComplete="off" maxLength={SUPPLIER_MAX.sells} />
        <TextField name="place" label={t('place')} optional defaultValue={s?.place} dir="auto" autoComplete="off" maxLength={SUPPLIER_MAX.place} />
        <TextField name="creditDays" label={t('creditDays')} optional hint={t('creditDaysHint')} defaultValue={s?.creditDays ? String(s.creditDays) : ''} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={3} />
        <TextField name="vatNumber" label={t('vatNumber')} optional hint={t('vatNumberHint')} defaultValue={s?.vatNumber} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={20} />
        <TextField name="iban" label={t('iban')} optional defaultValue={s?.iban} dir="ltr" autoComplete="off" maxLength={34} />
        <SelectField name="language" label={t('language')} hint={t('languageHint')} defaultValue={s?.language ?? 'ar'} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
        {opening ? <TextField name="opening" label={t('opening')} optional hint={t('openingHint')} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} /> : null}
      </div>
      <TextArea name="notes" label={t('notes')} optional defaultValue={s?.notes} dir="auto" maxLength={SUPPLIER_MAX.notes} />
      {s ? <CheckboxField name="active" label={t('active')} hint={t('activeHint')} defaultChecked={s.active} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormMessage />
      <SubmitButton className="self-start">{t(s ? 'saveAgain' : 'saveSupplier')}</SubmitButton>
    </>
  );
}
