'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { Icon } from '@/components/ui/Icon';
import { parsePrice, priceInput } from '@/domain/catalog';
import { CLOSE_REASON_MAX } from '@/domain/payment';
import { formatMoney, signedMoney } from '@/i18n/format';

/** A typed amount; none while empty or not one yet. */
const typedAmount = (typed: string) => (typed.trim() ? parsePrice(typed) : null);

/**
 * Counting the drawer and closing the day (the prototype's "Count and close"). As the cash
 * counted is typed, the difference with what is expected shows; the server checks it again.
 *
 * `opening` is the float the last close left in the drawer; none at a showroom's first close,
 * which asks what the drawer started with.
 */
export function CashCloseForm({ action, cash, opening, kept }: { action: FormAction; cash: number; opening: number | null; kept: number }) {
  const t = useTranslations('finance.cash');
  const locale = useLocale();
  const [openingTyped, setOpeningTyped] = useState('');
  const [countedTyped, setCountedTyped] = useState('');
  const start = opening ?? typedAmount(openingTyped) ?? 0;
  const expected = start + cash;
  const counted = typedAmount(countedTyped);
  const difference = counted === null ? null : counted - expected;
  return (
    <ActionForm action={action} className="flex flex-col gap-3">
      {opening === null ? (
        <>
          <TextField
            name="opening"
            label={t('openingFirst')}
            hint={t('openingFirstHint')}
            placeholder="0"
            onChange={(e) => setOpeningTyped(e.currentTarget.value)}
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            className="w-[220px]"
          />
          <p className="m-0 font-semibold [font-variant-numeric:tabular-nums]">
            {t('expectedLine', { amount: formatMoney(expected, locale) })}
          </p>
        </>
      ) : null}
      <div className="flex flex-wrap items-start gap-3">
        <TextField
          name="counted"
          label={t('counted')}
          placeholder={priceInput(Math.max(0, expected))}
          onChange={(e) => setCountedTyped(e.currentTarget.value)}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          className="w-[160px]"
        />
        <TextField name="kept" label={t('kept')} hint={t('keptHint')} defaultValue={kept ? priceInput(kept) : ''} inputMode="decimal" dir="ltr" autoComplete="off" className="w-[220px]" />
      </div>
      {difference !== null && difference !== 0 ? (
        <p className="m-0 font-semibold text-late">
          {t('columns.difference')}: <bdi>{signedMoney(difference, locale)}</bdi>
        </p>
      ) : null}
      <TextArea name="reason" label={t('reason')} hint={t('reasonHint')} optional={!difference} maxLength={CLOSE_REASON_MAX} rows={2} />
      <SubmitButton className="self-start">
        <Icon name="check" size={16} />
        {t('submit')}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}
