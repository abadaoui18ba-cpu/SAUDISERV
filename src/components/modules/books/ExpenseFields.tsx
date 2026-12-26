'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { SourceFields, type Drawer } from '@/components/forms/SourceFields';
import { carriesVat, EXPENSE_WHAT_MAX, isExpenseKind, type ExpenseKind } from '@/domain/modules/books/expense';
import { localName } from '@/i18n/text';

export interface ExpenseStart {
  what?: string;
  kind?: string;
  amount?: string;
  invoice?: boolean;
  from?: string;
  branch?: string;
  monthly?: boolean;
  quarter?: string;
}

/** An expense: what it is, how much, with a tax invoice or not, where the money came from and which showroom it is for. */
export function ExpenseFields({ kinds, settling, drawers, branches, registered, quarters, today, start }: {
  kinds: readonly ExpenseKind[]; settling: readonly ExpenseKind[]; drawers: readonly Drawer[]; branches: readonly { id: string; nameAr: string; nameEn: string | null }[]; registered: boolean; quarters: readonly string[]; today: string; start: ExpenseStart;
}) {
  const t = useTranslations('books'), locale = useLocale(), { state } = useActionForm();
  const [kind, setKind] = useState(state.values?.kind ?? start.kind ?? '');
  const taxed = registered && (!isExpenseKind(kind) || carriesVat(kind));
  return (
    <div className="flex flex-col gap-4" onChange={(e) => { const el = e.target as unknown as HTMLSelectElement; if (el.name === 'kind') setKind(el.value); }}>
      <TextField name="what" label={t('expense.what')} placeholder={t('expense.whatPlaceholder')} defaultValue={start.what} maxLength={EXPENSE_WHAT_MAX} autoComplete="off" />
      <div className="grid gap-4 wide:grid-cols-2">
        <SelectField name="kind" label={t('expense.kind')} defaultValue={start.kind ?? ''} options={[{ value: '', label: t('expense.choose') }, ...kinds.map((k) => ({ value: k, label: t(`kinds.${k}`) }))]} />
        <TextField name="amount" label={t('expense.amount')} defaultValue={start.amount} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} />
      </div>
      {kind === 'vat' ? (
        <SelectField name="quarter" label={t('expense.quarter')} defaultValue={start.quarter ?? quarters[0]} options={quarters.map((q) => { const [year = '', n = ''] = q.split('-'); return { value: q, label: t('vat.quarter', { n, year }) }; })} />
      ) : null}
      {settling.some((k) => k === kind) ? <p className="m-0 text-[12.5px] text-muted">{t('expense.settling')}</p> : null}
      {taxed ? <CheckboxField name="invoice" label={t('expense.invoice')} hint={t('expense.invoiceHint')} defaultChecked={start.invoice ?? false} /> : null}
      <SourceFields drawers={drawers} today={today} first={start.from} />
      {branches.length > 1 ? (
        <SelectField name="branch" label={t('expense.branch')} hint={t('expense.branchHint')} defaultValue={start.branch ?? ''} options={[{ value: '', label: t('expense.whole') }, ...branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]} />
      ) : null}
      <CheckboxField name="monthly" label={t('expense.monthly')} hint={t('expense.monthlyHint')} defaultChecked={start.monthly ?? false} />
      <FormMessage />
      <SubmitButton className="self-start">{t('expense.save')}</SubmitButton>
    </div>
  );
}
