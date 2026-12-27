'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { COVER, FOCUS } from '@/components/forms/cover';
import { SubmitButton } from '@/components/forms/fields';
import { Button, iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { isLengthUnit, LENGTH_UNITS, LOT_MAX, type LengthUnit } from '@/domain/amounts';
import { ROLLS_AT_ONCE } from '@/domain/modules/stock/cloth';

interface Row {
  key: number;
  length: string;
  lot: string;
  price: string;
}

const FIELDS = ['length', 'lot', 'price'] as const;

/**
 * Rolls taken in, a row for each: `length:0`, `lot:0`, `price:0`, and so on. Rolls that come together
 * are much the same, so another one starts as a copy of the last.
 */
export function TakeInFields({ cloths, clothId, costs }: { cloths: { id: string; name: string; /** Its usual roll, metres as typed */ roll: string }[]; clothId: string; costs: boolean }) {
  const t = useTranslations('stock.fields');
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const usual = (cloth: string) => cloths.find((c) => c.id === cloth)?.roll ?? '';
  const [cloth, setCloth] = useState(sent?.cloth ?? clothId);
  const [unit, setUnit] = useState<LengthUnit>(isLengthUnit(sent?.unit) ? sent.unit : 'm');
  const [rows, setRows] = useState<Row[]>(() => {
    const typed = sent ? Array.from({ length: ROLLS_AT_ONCE }, (_, i) => ({ key: i, length: sent[`length:${i}`] ?? '', lot: sent[`lot:${i}`] ?? '', price: sent[`price:${i}`] ?? '' })).filter((r) => `length:${r.key}` in sent) : [];
    return typed.length ? typed : [{ key: 0, length: usual(clothId), lot: '', price: '' }];
  });
  const set = (key: number, field: (typeof FIELDS)[number], value: string) => setRows((all) => all.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  // A length nobody typed follows the cloth, whose rolls are measured in metres.
  const follow = (from: string, to: string) => setRows((all) => all.map((r) => (!r.length || r.length === from ? { ...r, length: to } : r)));
  const chooseCloth = (next: string) => {
    if (unit === 'm') follow(usual(cloth), usual(next));
    setCloth(next);
  };
  const chooseUnit = (next: LengthUnit) => {
    if (next === 'm') follow('', usual(cloth));
    else follow(usual(cloth), '');
    setUnit(next);
  };
  const clothError = state.errors?.cloth;
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1">
          <label htmlFor={`${id}-cloth`} className="text-xs font-semibold text-muted">
            {t('cloth')}
          </label>
          <select id={`${id}-cloth`} name="cloth" defaultValue={cloth} onChange={(e) => chooseCloth(e.currentTarget.value)} aria-invalid={clothError ? true : undefined} aria-describedby={clothError ? `${id}-cloth-error` : undefined} className={`${INPUT} cursor-pointer`}>
            <option value="">{t('chooseCloth')}</option>
            {cloths.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <FieldError id={`${id}-cloth-error`} error={clothError} />
        </div>
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('unit')}</legend>
          <div className="inline-flex max-w-full flex-wrap gap-0.5 self-start rounded-[22px] bg-idle-bg p-[3px]">
            {LENGTH_UNITS.map((u) => (
              <label key={u} className={`relative inline-flex min-h-[34px] cursor-pointer items-center rounded-full px-3 font-semibold text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11 ${FOCUS}`}>
                <input type="radio" name="unit" value={u} checked={unit === u} onChange={() => chooseUnit(u)} className={COVER} />
                {t(u === 'm' ? 'metres' : 'yards')}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((row, i) => (
          <li key={row.key} className="flex flex-col gap-2 rounded-lg border border-line p-3">
            {/* Which of those that came: its own number is given when it is taken in. */}
            {rows.length > 1 ? (
              <div className="flex min-h-8 items-center justify-between gap-2">
                <b>{t('rollNo', { n: i + 1, count: rows.length })}</b>
                <button type="button" onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))} aria-label={t('remove', { n: i + 1 })} title={t('remove', { n: i + 1 })} className={iconButtonClass('quiet')}>
                  <Icon name="x" size={16} />
                </button>
              </div>
            ) : null}
            <div className="flex flex-wrap items-start gap-3">
              {FIELDS.filter((f) => costs || f !== 'price').map((field) => {
                const name = `${field}:${i}`;
                const error = state.errors?.[name];
                return (
                  <div key={field} className={`flex flex-col gap-1 ${field === 'lot' ? 'min-w-[140px] flex-[1_1_160px]' : field === 'price' ? 'w-[190px]' : 'w-[130px]'}`}>
                    <label htmlFor={`${id}-${field}-${row.key}`} className="text-xs font-semibold text-muted">
                      {t(field)} {field === 'length' ? null : <span className="font-normal">{t('optional')}</span>}
                    </label>
                    <input
                      id={`${id}-${field}-${row.key}`}
                      name={name}
                      value={row[field]}
                      onChange={(e) => set(row.key, field, e.currentTarget.value)}
                      inputMode={field === 'lot' ? 'text' : 'decimal'}
                      dir="ltr"
                      autoComplete="off"
                      maxLength={field === 'lot' ? LOT_MAX : 12}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-${field}-error-${row.key}` : undefined}
                      className={INPUT}
                    />
                    <FieldError id={`${id}-${field}-error-${row.key}`} error={error} />
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[12.5px] text-muted">
        {t('lotHint')} {costs ? t('priceHint') : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{t('takeIn', { count: rows.length })}</SubmitButton>
        {rows.length < ROLLS_AT_ONCE ? (
          <Button onClick={() => setRows((all) => { const last = all[all.length - 1]; return last ? [...all, { ...last, key: Math.max(...all.map((r) => r.key)) + 1 }] : all; })}>
            <Icon name="plus" size={16} />
            {t('addRoll')}
          </Button>
        ) : null}
      </div>
      <FormMessage />
    </>
  );
}
