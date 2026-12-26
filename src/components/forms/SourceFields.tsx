'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { drawerSource } from '@/domain/payout';
import { formatMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { useActionForm } from './ActionForm';
import { FieldError, INPUT } from './CellField';
import { TextField } from './fields';

export interface Drawer {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** What it should hold now, halalas; null before its first close */
  held: number | null;
}

/** Where money leaves from, or comes back into: a showroom's drawer, now, or the bank or other cash on some day. The names are `from` and `day`. */
export function SourceFields({ drawers, today, back = false, first = 'bank_transfer', onFrom }: { drawers: readonly Drawer[]; today: string; back?: boolean; first?: string; onFrom?: (from: string) => void }) {
  const t = useTranslations('forms.source');
  const locale = useLocale();
  const id = useId();
  const { state } = useActionForm();
  const [from, setFrom] = useState(state.values?.from ?? first);
  const error = state.errors?.from;
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-muted">
          {t(back ? 'into' : 'from')}
        </label>
        <select
          id={id}
          name="from"
          defaultValue={from}
          onChange={(e) => { setFrom(e.currentTarget.value); onFrom?.(e.currentTarget.value); }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${INPUT} cursor-pointer`}
        >
          <option value="bank_transfer">{t('bank_transfer')}</option>
          {drawers.map((d) => {
            const branch = localName(locale, d.nameAr, d.nameEn), name = drawers.length > 1 ? t(back ? 'intoDrawerOf' : 'drawerOf', { branch }) : t(back ? 'intoDrawer' : 'drawer');
            return (
              <option key={d.id} value={drawerSource(d.id)}>
                {d.held === null || back ? name : `${name} (${t('holds', { amount: formatMoney(d.held, locale) })})`}
              </option>
            );
          })}
          <option value="mada">{t('mada')}</option>
          <option value="cash">{t('cash')}</option>
        </select>
        <FieldError id={`${id}-error`} error={error} />
      </div>
      {from.startsWith('drawer:') ? (
        <p className="m-0 text-[12.5px] text-muted">{t(back ? 'drawerBack' : 'drawerNow')}</p>
      ) : (
        <TextField name="day" label={t('day')} type="date" defaultValue={today} max={today} className="max-w-[220px]" />
      )}
    </>
  );
}
