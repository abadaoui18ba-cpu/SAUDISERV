'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError } from '@/components/forms/CellField';
import { RadioCards, SubmitButton, TextField } from '@/components/forms/fields';
import { RETURN_REASONS, RETURN_WAYS } from '@/domain/modules/buy/order';
import { formatMetres } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { ReturnPage } from '@/server/modules/buy/goods';

/** What is wrong with goods that came, which of them, and what was agreed: back for their value, back for others, or kept for less. */
export function ReturnFields({ page, latest }: { page: ReturnPage; /** The last day another one may be expected */ latest: string }) {
  const t = useTranslations('buy.fields');
  const tr = useTranslations('buy');
  const locale = useLocale();
  const { state } = useActionForm();
  const [way, setWay] = useState(state.values?.way ?? '');
  const metres = (cm: number) => isolate(formatMetres(cm, locale));
  const place = page.line.kind === 'goods' ? 'shelf' : 'stock';
  const error = state.errors?.rolls;
  // A swap is still to come, so an order that was cut short can't wait for one.
  const ways = RETURN_WAYS.filter((w) => w !== 'swap' || !page.cutShort);
  return (
    <>
      {page.rolls.length ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" aria-describedby={error ? 'rolls-error' : undefined}>
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('whichRolls')}</legend>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-2 p-0">
            {page.rolls.map((r, i) => {
              // One that was cut up can't go back; its price can still be lowered.
              const gone = r.leftCm === 0 && way !== 'less';
              return (
                <li key={r.roll}>
                  <label className={`flex min-h-11 items-start gap-2.5 rounded-[10px] border border-line bg-surface px-3 py-2.5 has-checked:border-ink has-checked:bg-surface-2 ${gone ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input type="checkbox" name={`roll:${r.roll}`} defaultChecked={state.values?.[`roll:${r.roll}`] === 'on'} disabled={gone} aria-invalid={error && i === 0 ? true : undefined} className="mt-0.5 size-4 flex-none accent-[var(--ink)]" />
                    <span className="flex flex-col">
                      <span className="font-semibold">{t('roll', { number: r.roll })}</span>
                      <span className="text-[12.5px] text-muted">{[r.lot ? t('lotIs', { lot: isolate(r.lot) }) : null, r.leftCm === 0 ? t('usedUp') : r.leftCm < r.cm ? t('leftOf', { now: metres(r.leftCm), length: metres(r.cm) }) : metres(r.cm)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <FieldError id="rolls-error" error={error} />
        </fieldset>
      ) : (
        <TextField name="count" label={t('howMany')} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={6} className="max-w-[200px]" hint={t('ofKept', { goods: tr(`units.${page.line.unit}`, { count: page.kept }) })} />
      )}
      <RadioCards name="reason" legend={t('whatsWrong')} options={RETURN_REASONS.map((r) => ({ value: r, label: tr(`reasons.${r}`) }))} />
      <div onChange={(e) => { const input = e.target as HTMLInputElement; if (input.name === 'way') setWay(input.value); }}>
        <RadioCards name="way" legend={t('whatAgreed')} options={ways.map((w) => ({ value: w, label: t(`way.${w}`), hint: t(`wayHint.${w}`, { place }) }))} />
      </div>
      {way === 'less' ? <TextField name="amount" label={t('amountOff')} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={14} className="max-w-[260px]" hint={t('amountOffHint')} /> : null}
      {way === 'swap' ? <TextField name="expectedOn" label={t('otherOn')} type="date" defaultValue={page.expectedOn} min={page.today} max={latest} className="max-w-[260px]" /> : null}
      <FormMessage />
      <SubmitButton className="self-start">{t(way === 'less' ? 'sendLess' : way === 'swap' ? 'sendSwap' : 'sendBack')}</SubmitButton>
    </>
  );
}
