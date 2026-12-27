'use client';

import { useLocale, useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import type { Drawer } from '@/components/forms/SourceFields';
import { MOVE_KINDS } from '@/domain/modules/books/move';
import { formatMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';

/** Cash taken to the bank or out of it, and what the owner took or put in: how much, and from where. */
export function MoveFields({ drawers, bank, cash, today, first }: { drawers: readonly Drawer[]; bank: number | null; cash: number | null; today: string; first: string }) {
  const t = useTranslations('books'), locale = useLocale();
  const holds = (name: string, amount: number | null) => (amount === null ? name : t('move.holds', { name, amount: formatMoney(Math.max(0, amount), locale) }));
  const boxes = [
    ...drawers.map((d) => ({ value: `drawer:${d.id}`, label: holds(drawers.length > 1 ? t('boxes.drawer', { branch: localName(locale, d.nameAr, d.nameEn) }) : t('boxes.drawerOne'), d.held) })),
    { value: 'cash', label: holds(t('boxes.outside'), cash) },
  ];
  return (
    // Cash taken out of the bank always goes to the cash outside the drawers: nothing to choose.
    <div className="group/form flex flex-col gap-4">
      <RadioCards name="kind" legend={t('move.kind')} defaultValue={first} options={MOVE_KINDS.map((k) => ({ value: k, label: t(`move.kinds.${k}`), hint: t(`move.hints.${k}`) }))} />
      <TextField name="amount" label={t('move.amount')} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} className="max-w-[320px]" />
      <div className="group-has-[[name=kind][value=withdraw]:checked]/form:hidden">
        <SelectField name="box" label={t('move.from')} defaultValue={boxes[0]?.value} options={[...boxes, { value: 'bank', label: holds(t('move.fromBank'), bank) }]} />
      </div>
      <TextField name="day" label={t('move.day')} type="date" defaultValue={today} max={today} hint={t('move.dayHint')} className="max-w-[320px]" />
      <FormMessage />
      <SubmitButton className="self-start">{t('move.save')}</SubmitButton>
    </div>
  );
}
