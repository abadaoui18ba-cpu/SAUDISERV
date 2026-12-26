'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { parseRiyals } from '@/domain/amounts';
import { PAYMENT_NOTE_MAX } from '@/domain/modules/buy/account';
import { drawerSource } from '@/domain/modules/buy/pay';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';

export interface Drawer {
  id: string;
  nameAr: string;
  nameEn: string | null;
  held: number | null;
}

/** An amount paid to a supplier, or given back by it: from a showroom's drawer now, or by the bank on some day. */
export function PayFields({ drawers, most, today, back = false, amount }: { drawers: readonly Drawer[]; /** What is owed in all, or what was ever paid when it is given back */ most: number; today: string; back?: boolean; /** As it is filled in */ amount: string }) {
  const t = useTranslations('buy.fields');
  const locale = useLocale();
  const id = useId();
  const { state } = useActionForm();
  const [typed, setTyped] = useState(state.values?.amount ?? amount);
  const [from, setFrom] = useState(state.values?.from ?? 'bank_transfer');
  const halalas = parseRiyals(typed);
  const over = !back && halalas !== null && halalas > most;
  const amountError = state.errors?.amount;
  const fromError = state.errors?.from;
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_150px] flex-col gap-1">
          <label htmlFor={`${id}-amount`} className="text-xs font-semibold text-muted">
            {t(back ? 'amountBack' : 'amount')}
          </label>
          <input id={`${id}-amount`} name="amount" value={typed} onChange={(e) => setTyped(e.currentTarget.value)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} aria-invalid={amountError ? true : undefined} aria-describedby={amountError ? `${id}-amount-error` : undefined} className={INPUT} />
          <FieldError id={`${id}-amount-error`} error={amountError} />
        </div>
        <div className="flex min-w-0 flex-[2_1_220px] flex-col gap-1">
          <label htmlFor={`${id}-from`} className="text-xs font-semibold text-muted">
            {t(back ? 'into' : 'from')}
          </label>
          <select id={`${id}-from`} name="from" defaultValue={from} onChange={(e) => setFrom(e.currentTarget.value)} aria-invalid={fromError ? true : undefined} aria-describedby={fromError ? `${id}-from-error` : undefined} className={`${INPUT} cursor-pointer`}>
            <option value="bank_transfer">{t('sources.bank_transfer')}</option>
            {drawers.map((d) => (
              <option key={d.id} value={drawerSource(d.id)}>
                {drawers.length > 1 ? t('sources.drawerOf', { branch: localName(locale, d.nameAr, d.nameEn) }) : t('sources.drawer')}
                {d.held === null || back ? '' : ` (${t('sources.holds', { amount: formatMoney(d.held, locale) })})`}
              </option>
            ))}
            <option value="mada">{t('sources.mada')}</option>
            <option value="cash">{t('sources.cash')}</option>
          </select>
          <FieldError id={`${id}-from-error`} error={fromError} />
        </div>
      </div>
      {from.startsWith('drawer:') ? (
        <p className="m-0 text-[12.5px] text-muted">{t(back ? 'drawerBack' : 'drawerNow')}</p>
      ) : (
        <TextField name="day" label={t('paidOn')} type="date" defaultValue={today} max={today} className="max-w-[220px]" />
      )}
      <TextField name="note" label={t('payNote')} optional dir="auto" autoComplete="off" maxLength={PAYMENT_NOTE_MAX} />
      {over ? <CheckboxField name="ahead" label={t('ahead', { amount: isolate(formatMoney((halalas ?? 0) - most, locale)) })} /> : null}
      <FormMessage />
      <SubmitButton className="self-start">{t(back ? 'recordBack' : 'pay')}</SubmitButton>
    </>
  );
}
