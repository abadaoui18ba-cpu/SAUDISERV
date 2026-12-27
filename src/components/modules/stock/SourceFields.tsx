'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { TextField } from '@/components/forms/fields';
import { OWN_CLOTH_MAX } from '@/domain/order';
import { formatMetres } from '@/i18n/format';

export interface SourceValue {
  /** A cloth of the shop's by its id, "own", "none", or empty while nobody said */
  from: string;
  ownWhat: string;
  ownMetres: string;
  pieceMetres: string;
}

/** What an order is made from, and what one piece of it takes. */
export function SourceFields({ cloths, value, usualCm }: { cloths: { id: string; name: string; freeCm: number }[]; value: SourceValue; /** What the shop typed for such a garment; null while it hasn't */ usualCm: number | null }) {
  const t = useTranslations('stock.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  const [from, setFrom] = useState(state.values?.cloth ?? value.from);
  const error = state.errors?.cloth;
  return (
    <>
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-muted">
          {t('from')}
        </label>
        <select id={id} name="cloth" defaultValue={from} onChange={(e) => setFrom(e.currentTarget.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className={`${INPUT} cursor-pointer`}>
          {value.from ? null : <option value="">{t('choose')}</option>}
          {cloths.length ? (
            <optgroup label={t('cloths')}>
              {cloths.map((c) => (
                <option key={c.id} value={c.id}>
                  {t('option', { name: c.name, free: formatMetres(c.freeCm, locale) })}
                </option>
              ))}
            </optgroup>
          ) : null}
          <option value="own">{t('own')}</option>
          <option value="none">{t('none')}</option>
        </select>
        <FieldError id={`${id}-error`} error={error} />
      </div>
      {from === 'own' ? (
        <div className="flex flex-wrap items-start gap-3">
          <TextField name="ownWhat" label={t('ownWhat')} defaultValue={value.ownWhat} maxLength={OWN_CLOTH_MAX} autoComplete="off" className="min-w-0 flex-[1_1_220px]" />
          <TextField name="ownMetres" label={t('ownMetres')} defaultValue={value.ownMetres} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={8} className="w-[140px]" />
        </div>
      ) : null}
      {from === 'none' ? null : (
        <TextField
          name="pieceMetres"
          label={t('pieceMetres')}
          optional
          hint={usualCm === null ? t('pieceMetresNone') : t('pieceMetresHint', { metres: formatMetres(usualCm, locale) })}
          defaultValue={value.pieceMetres}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          maxLength={8}
          className="max-w-[320px]"
        />
      )}
    </>
  );
}
