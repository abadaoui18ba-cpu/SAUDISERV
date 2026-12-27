'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError } from '@/components/forms/CellField';
import { SourceFields, type Drawer } from '@/components/forms/SourceFields';
import { Note } from '@/components/ui/Note';
import { formatMoney } from '@/i18n/format';

/** Who was paid (everybody, unless somebody is left out), and from where. */
export function WagesPaid({ slips, drawers, today }: { slips: readonly { id: string; name: string; net: number }[]; drawers: readonly Drawer[]; today: string }) {
  const t = useTranslations('people.pay');
  const locale = useLocale();
  const { state } = useActionForm();
  const [out, setOut] = useState<ReadonlySet<string>>(() => new Set(state.values ? slips.filter((s) => !(`slip:${s.id}` in (state.values ?? {}))).map((s) => s.id) : []));
  const [from, setFrom] = useState(state.values?.from ?? 'bank_transfer');
  const total = slips.filter((s) => !out.has(s.id)).reduce((sum, s) => sum + s.net, 0);
  return (
    <>
      <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
        <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('who')}</legend>
        {slips.map((s) => (
          <label key={s.id} className="flex min-h-9 cursor-pointer items-center gap-2.5 max-wide:min-h-11">
            <input
              type="checkbox"
              name={`slip:${s.id}`}
              defaultChecked={!out.has(s.id)}
              onChange={(e) => { const next = new Set(out); if (e.currentTarget.checked) next.delete(s.id); else next.add(s.id); setOut(next); }}
              className="size-4 flex-none accent-[var(--ink)]"
            />
            <bdi className="min-w-0 flex-1">{s.name}</bdi>
            <span className="whitespace-nowrap [font-variant-numeric:tabular-nums]">{formatMoney(s.net, locale)}</span>
          </label>
        ))}
        <FieldError id="wages-who-error" error={state.errors?.who} />
        <p className="m-0 flex justify-between gap-4 border-t border-line pt-2 font-bold"><span>{t('net')}</span><span className="[font-variant-numeric:tabular-nums]">{formatMoney(total, locale)}</span></p>
      </fieldset>
      <SourceFields drawers={drawers} today={today} onFrom={setFrom} />
      {from === 'cash' || from.startsWith('drawer:') ? <Note>{t('wageCash')}</Note> : null}
    </>
  );
}
