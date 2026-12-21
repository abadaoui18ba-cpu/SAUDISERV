import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { priceInput } from '@/domain/catalog';
import { EXTRA_ITEMS, extraField, PACK_ITEMS, PACK_LINE_MAX, PACK_NAME_MAX, type Pack } from '@/domain/packs';
import { PERIODS } from '@/domain/subscription';
import { savePackAction } from '@/app/admin/actions';
import { FormGroup } from './FormGroup';

const price = (halalas: number | null | undefined) => (halalas === null || halalas === undefined ? '' : priceInput(halalas));
const number = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

/**
 * The console's plan form (decisions 312 and 313): its names, its prices, what it covers, and a
 * flexible plan's extras. Empty prices are on request, empty numbers no limit; the server checks
 * all of it again (src/domain/packs.ts checkPack).
 */
export async function PackForm({ pack }: { pack: Pack | null }) {
  const t = await getTranslations('admin.packs.form');
  return (
    <ActionForm action={savePackAction.bind(null, pack?.id ?? null)} className="flex flex-col gap-5">
      <FormGroup title={t('names')} lead={t('namesLead')}>
        <TextField name="nameAr" label={t('nameAr')} maxLength={PACK_NAME_MAX} dir="rtl" lang="ar" defaultValue={pack?.nameAr} required autoComplete="off" />
        <TextField name="nameEn" label={t('nameEn')} maxLength={PACK_NAME_MAX} dir="ltr" lang="en" defaultValue={pack?.nameEn} optional autoComplete="off" />
        <TextField name="lineAr" label={t('lineAr')} maxLength={PACK_LINE_MAX} dir="rtl" lang="ar" defaultValue={pack?.lineAr} optional autoComplete="off" />
        <TextField name="lineEn" label={t('lineEn')} maxLength={PACK_LINE_MAX} dir="ltr" lang="en" defaultValue={pack?.lineEn} optional autoComplete="off" />
      </FormGroup>
      <FormGroup title={t('prices')} lead={t('pricesLead')}>
        {PERIODS.map((period) => (
          <TextField
            key={period}
            name={period === 'month' ? 'monthPrice' : 'yearPrice'}
            label={t(period === 'month' ? 'monthPrice' : 'yearPrice')}
            inputMode="decimal"
            dir="ltr"
            maxLength={12}
            autoComplete="off"
            defaultValue={price(pack?.prices[period])}
            optional
          />
        ))}
      </FormGroup>
      <FormGroup title={t('covers')} lead={t('coversLead')} columns={4}>
        {PACK_ITEMS.map((item) => (
          <TextField key={item} name={item} label={t(item)} inputMode="numeric" dir="ltr" maxLength={4} autoComplete="off" defaultValue={number(pack?.limits[item])} optional />
        ))}
      </FormGroup>
      <FormGroup title={t('extras')} lead={t('extrasLead')}>
        {EXTRA_ITEMS.flatMap((item) =>
          PERIODS.map((period) => {
            const field = extraField(item, period);
            return (
              <TextField
                key={field}
                name={field}
                label={t(field as 'extraPointsOfSaleMonth')}
                inputMode="decimal"
                dir="ltr"
                maxLength={12}
                autoComplete="off"
                defaultValue={price(pack?.extras[item][period])}
                optional
              />
            );
          }),
        )}
      </FormGroup>
      <CheckboxField name="shown" label={t('shown')} hint={t('shownHint')} defaultChecked={pack?.shown ?? true} />
      <div className="flex flex-col gap-2">
        <FormMessage />
        <div>
          <SubmitButton>{t(pack ? 'save' : 'create')}</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
