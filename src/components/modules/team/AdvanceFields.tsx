'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { INPUT } from '@/components/forms/CellField';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { SourceFields, type Drawer } from '@/components/forms/SourceFields';
import { parseRiyals } from '@/domain/amounts';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';

export interface AdvancePerson {
  id: string;
  name: string;
  /** What they usually earn in a month, halalas */
  wage: number;
  rest: number;
  monthly: number | null;
}

/** An advance: to whom, how much, how much of it each month's pay takes back, and where the money comes from. */
export function AdvanceFields({ people, first, amount, drawers, today }: { people: readonly AdvancePerson[]; first: string | null; amount: string; drawers: readonly Drawer[]; today: string }) {
  const t = useTranslations('people.advances');
  const locale = useLocale();
  const id = useId();
  const { state } = useActionForm();
  const [who, setWho] = useState(state.values?.person ?? first ?? people[0]?.id ?? '');
  const [typed, setTyped] = useState({ amount: state.values?.amount ?? amount, monthly: state.values?.monthly ?? '' });
  const person = people.find((p) => p.id === who), tenth = Math.floor((person?.wage ?? 0) / 10);
  const total = (parseRiyals(typed.amount) ?? 0) + (person?.rest ?? 0), monthly = parseRiyals(typed.monthly) ?? 0;
  const money = (n: number) => isolate(formatMoney(n, locale));
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-muted">{t('person')}</label>
        <select id={id} name="person" defaultValue={who} onChange={(e) => setWho(e.currentTarget.value)} className={`${INPUT} cursor-pointer`}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {person ? <p className="m-0 text-[12.5px] text-muted">{t('askedWhat', { wage: money(person.wage), tenth: money(tenth) })} {person.rest > 0 ? t('askedLeft', { rest: money(person.rest) }) : null}</p> : null}
      </div>
      <div className="grid gap-4 wide:grid-cols-2" onChange={(e) => { const el = e.target as HTMLInputElement; if (el.name === 'amount' || el.name === 'monthly') setTyped({ ...typed, [el.name]: el.value }); }}>
        <TextField name="amount" label={t('amount')} defaultValue={amount} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} />
        <TextField name="monthly" label={t('monthly')} hint={total > 0 && monthly > 0 ? t('months', { count: Math.ceil(total / monthly) }) : t('monthlyHint', { tenth: money(tenth) })} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} />
      </div>
      {monthly > tenth || state.errors?.monthly ? <CheckboxField name="agreed" label={t('agreed')} /> : null}
      <SourceFields drawers={drawers} today={today} first={drawers.length ? `drawer:${drawers[0]?.id}` : 'cash'} />
      <FormMessage />
      <SubmitButton className="self-start">{t('save')}</SubmitButton>
    </>
  );
}
