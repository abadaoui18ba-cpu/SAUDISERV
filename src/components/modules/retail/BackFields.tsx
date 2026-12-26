'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError } from '@/components/forms/CellField';
import { SubmitButton, TextArea } from '@/components/forms/fields';
import { iconButtonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import type { GoodsGroup } from '@/domain/modules/retail/ready';
import { keptLine, lineOf, settle } from '@/domain/modules/retail/sale';
import { formatMoney } from '@/i18n/format';
import { localName, isolate } from '@/i18n/text';
import type { BackView, SaleLine } from '@/server/modules/retail/sell';
import { GoBar } from './GoBar';
import type { AddOwn } from './OwnItem';
import { PayBy } from './PayBy';
import { addSize, BasketRows, basketJson, Picker, rowQuantity, sizesById, typedRows, type Row } from './Picker';
import { enterStays } from './useScanner';

type Back = Record<string, { quantity: number; damaged: number }>;

function sentBack(json: string | undefined): Back {
  try {
    const back: unknown = JSON.parse(json ?? '{}');
    return typeof back === 'object' && back !== null && !Array.isArray(back) ? (back as Back) : {};
  } catch {
    return {};
  }
}

/** What comes back of a sale, what the customer takes instead, and what is given back or still paid. */
export function BackFields({ view, groups, methods, add }: { view: BackView; groups: Record<GoodsGroup, string>; methods: { value: string; label: string }[]; add: AddOwn }) {
  const t = useTranslations('retail.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const sizes = useMemo(() => sizesById(view.goods), [view.goods]);
  const [back, setBack] = useState<Back>(() => sentBack(sent?.back));
  const [picked, setRows] = useState<Row[]>(() => typedRows(sent?.rows));
  // Something put aside since it was picked is out of what they take.
  const rows = picked.filter((r) => sizes.has(r.size));
  const [picking, setPicking] = useState(rows.length > 0);

  const comes = view.lines.some((l) => (back[l.id]?.quantity ?? 0) > 0);
  const kept = view.lines.reduce((sum, l) => sum + keptLine(l, back[l.id]?.quantity ?? 0).total, 0);
  const instead = rows.reduce((sum, r) => {
    const found = sizes.get(r.size), n = rowQuantity(r, found);
    return sum + (found && n ? lineOf(found.good.price, n, found.good.unit).total : 0);
  }, 0);
  const settled = settle(view.paid, kept + instead);
  // What is given back goes the way it was paid unless somebody says another; what is paid is asked.
  const [chosen, setMethod] = useState(sent?.method ?? '');
  const method = chosen || (settled.back > 0 ? (settled.backBy ?? '') : '');
  const change = (l: SaleLine, quantity: number, damaged: number) => {
    const q = Math.min(l.quantity, Math.max(0, quantity)), next = { ...back, [l.id]: { quantity: q, damaged: Math.min(q, Math.max(0, damaged)) } };
    if (!q) delete next[l.id];
    setBack(next);
  };
  const name = (l: SaleLine) => isolate(localName(locale, l.nameAr, l.nameEn));
  const errors = state.errors ?? {};
  return (
    <div onKeyDown={enterStays} className="grid items-start gap-4 wide:grid-cols-[minmax(0,1fr)_minmax(320px,390px)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t('comesBack')} titleId={`${id}-comes`}>
          <ul className="m-0 flex list-none flex-col p-0">
            {view.lines.map((l) => {
              const at = back[l.id] ?? { quantity: 0, damaged: 0 };
              return (
                <li key={l.id} className="flex flex-col gap-2 border-b border-line py-2.5 last:border-b-0 last:pb-0">
                  <span className="flex items-baseline justify-between gap-3">
                    <b className="min-w-0">{name(l)}</b>
                    <span className="flex-none text-muted [font-variant-numeric:tabular-nums]">{l.quantity > 1 ? `${l.quantity} × ${formatMoney(l.unitPrice, locale)}` : formatMoney(l.total, locale)}</span>
                  </span>
                  {l.whole || l.quantity === 1 ? (
                    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold max-wide:min-h-11">
                      <input type="checkbox" checked={at.quantity > 0} onChange={(e) => change(l, e.currentTarget.checked ? l.quantity : 0, 0)} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
                      {t(l.quantity > 1 || l.whole ? 'backAll' : 'itCameBack')}
                    </label>
                  ) : (
                    <Stepper label={t('quantity', { item: name(l) })} value={at.quantity} max={l.quantity} onChange={(n) => change(l, n, at.damaged)} of={t('of', { count: l.quantity })} locale={locale} />
                  )}
                  {at.quantity > 0 ? (
                    l.whole || l.quantity === 1 ? (
                      <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-muted max-wide:min-h-11">
                        <input type="checkbox" checked={at.damaged > 0} onChange={(e) => change(l, at.quantity, e.currentTarget.checked ? at.quantity : 0)} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
                        {t('damaged')}
                      </label>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2 text-muted">
                        <span>{t('damaged')}</span>
                        <Stepper label={`${t('damaged')}: ${name(l)}`} value={at.damaged} max={at.quantity} onChange={(n) => change(l, at.quantity, n)} of={t('of', { count: at.quantity })} locale={locale} />
                      </span>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
          <input type="hidden" name="back" value={JSON.stringify(back)} />
          <FieldError id={`${id}-back-error`} error={errors.back} />
        </Card>
        <Card title={t('instead')} titleId={`${id}-instead`}>
          <input type="hidden" name="rows" value={JSON.stringify(rows)} />
          <input type="hidden" name="instead" value={basketJson(rows, sizes)} />
          <BasketRows rows={rows} sizes={sizes} onChange={setRows} empty={t('insteadEmpty')} locale={locale} />
          <FieldError id={`${id}-instead-error`} error={errors.instead} />
          {picking ? (
            <Picker goods={view.goods} groups={groups} onPick={(s) => setRows((all) => addSize(all, s, sizes.get(s)?.good.unit ?? 'piece'))} locale={locale} own={view.manages ? { add, vat: view.vat } : null} />
          ) : (
            <button type="button" onClick={() => setPicking(true)} className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 self-start rounded-full border border-line bg-surface px-[18px] font-semibold hover:bg-surface-2"><Icon name="plus" size={16} />{t('instead')}</button>
          )}
        </Card>
      </div>
      <Card id="settle" className="scroll-mt-20 wide:sticky wide:top-[77px]">
        <input type="hidden" name="shownBack" value={comes || rows.length ? settled.back : 0} />
        <input type="hidden" name="shownDue" value={comes || rows.length ? settled.due : 0} />
        <dl className="m-0 flex flex-col">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="font-semibold">{t(settled.due > 0 ? 'pays' : 'giveBack')}</dt>
            <dd className="m-0 text-2xl font-bold [font-variant-numeric:tabular-nums]">{formatMoney(comes ? settled.back || settled.due : 0, locale)}</dd>
          </div>
        </dl>
        {comes && !settled.back && !settled.due ? <p className="m-0 text-muted">{t('even')}</p> : null}
        {comes && (settled.back > 0 || settled.due > 0) ? (
          <PayBy id="pay" legend={t(settled.due > 0 ? 'paysBy' : 'giveBackBy')} methods={methods} value={method} onChange={setMethod} error={errors.method} />
        ) : (
          <input type="hidden" name="method" value="" />
        )}
        <TextArea name="reason" label={t('reason')} rows={2} maxLength={200} />
        <FormMessage />
        <SubmitButton className="self-stretch">{t('takeBack')}</SubmitButton>
      </Card>
      {comes ? <GoBar to="settle" what={settled.back || settled.due ? `${t(settled.due > 0 ? 'pays' : 'giveBack')} · ${formatMoney(settled.back || settled.due, locale)}` : t('even')} go={t('goBack')} /> : null}
    </div>
  );
}

/** How many of a line's pieces, by one at a time. */
function Stepper({ label, value, max, onChange, of, locale }: { label: string; value: number; max: number; onChange: (n: number) => void; of: string; locale: string }) {
  return (
    <span role="group" aria-label={label} className="flex items-center gap-2">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 0} aria-label={`${label} −1`} className={iconButtonClass()}><span aria-hidden="true" className="text-lg leading-none">−</span></button>
      <b className="min-w-[2ch] text-center [font-variant-numeric:tabular-nums]" aria-live="polite">{value.toLocaleString(locale === 'ar' ? 'ar-u-nu-latn' : 'en')}</b>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`${label} +1`} className={iconButtonClass()}><Icon name="plus" size={15} /></button>
      <span className="text-muted">{of}</span>
    </span>
  );
}
