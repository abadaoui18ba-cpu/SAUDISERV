'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { TextField } from '@/components/forms/fields';
import { EXTRA_ITEMS, itemsOver, limitsWith, packPrice, sellsExtra, type ExtraItem, type Pack, type PackCounts } from '@/domain/packs';
import { toLatinDigits } from '@/domain/phone';
import { formatMoney } from '@/i18n/format';

/**
 * A plan as the picker shows it: the rules' plan, its name in the page's language, its prices, extras and
 * sections in words, and the sections the shop uses that it doesn't give.
 */
export type PickerPack = Pick<Pack, 'id' | 'prices' | 'limits' | 'extras'> & {
  name: string;
  priceLines: string[];
  extraText: Partial<Record<ExtraItem, string>>;
  sections: string | null;
  leavesOut: string | null;
};

/**
 * The plan and the numbers of a payment or a plan change in the console (decisions 315 and 316):
 * the plans given now, and for a flexible one, how many points of sale and workshops; then what
 * the shop pays for them, and whether it has more open than they cover, or uses a section they don't
 * give. The server works it all
 * out again: this only shows Khayt's admin what the choice makes.
 */
export function PlanPicker({ packs, defaultPackId, counts }: { packs: PickerPack[]; defaultPackId: string | null; counts: PackCounts }) {
  const t = useTranslations('admin.shop.plan.pay');
  const tp = useTranslations('packs');
  const locale = useLocale();
  const { state } = useActionForm();
  const legendId = useId();
  const echoed = state.values?.packId;
  const [packId, setPackId] = useState<string | null>(packs.some((p) => p.id === echoed) ? (echoed ?? null) : defaultPackId);
  const pack = packs.find((p) => p.id === packId) ?? null;
  // What is typed in the numbers, item by item, as the admin types it.
  const [typed, setTyped] = useState<Partial<Record<ExtraItem, string>>>({});
  const error = state.errors?.packId;

  // At first, what the shop has open (and at least what the plan includes).
  const startOf = (item: ExtraItem): number => Math.max(pack?.limits[item] ?? 0, counts[item]);
  const chosen = pack
    ? limitsWith(
        pack,
        Object.fromEntries(
          EXTRA_ITEMS.map((item) => {
            // As the server reads it: Arabic digits too.
            const text = toLatinDigits(typed[item] ?? state.values?.[item] ?? String(startOf(item))).trim();
            return [item, /^\d{1,4}$/.test(text) ? Number(text) : startOf(item)];
          }),
        ),
      )
    : null;
  const month = pack && chosen ? packPrice(pack, 'month', chosen) : null;
  const year = pack && chosen ? packPrice(pack, 'year', chosen) : null;
  const over = chosen ? itemsOver(chosen, counts) : [];

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0" aria-describedby={error ? `${legendId}-error` : undefined}>
        <legend id={legendId} className="mb-1 p-0 text-xs font-semibold text-muted">
          {t('plan')}
        </legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-2">
          {packs.map((p) => (
            <label
              key={p.id}
              className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[10px] border border-line bg-surface px-3 py-2.5 has-checked:border-ink has-checked:bg-surface-2"
            >
              <input
                type="radio"
                name="packId"
                value={p.id}
                checked={p.id === packId}
                onChange={() => {
                  setPackId(p.id);
                  setTyped({});
                }}
                className="mt-0.5 size-4 flex-none accent-[var(--ink)]"
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <bdi className="font-semibold">{p.name}</bdi>
                {p.priceLines.map((line) => (
                  <span key={line} className="text-[12.5px] text-muted">
                    {line}
                  </span>
                ))}
                {p.sections ? <span className="text-[12.5px] text-muted">{p.sections}</span> : null}
              </span>
            </label>
          ))}
        </div>
        {error ? (
          <p id={`${legendId}-error`} className="m-0 text-[12.5px] font-semibold text-bad">
            {error}
          </p>
        ) : null}
      </fieldset>
      {pack && EXTRA_ITEMS.some((item) => sellsExtra(pack, item)) ? (
        <fieldset key={pack.id} className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('numbers')}</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
            {EXTRA_ITEMS.filter((item) => sellsExtra(pack, item)).map((item) => (
              <TextField
                key={item}
                name={item}
                label={tp(`items.${item}`)}
                hint={
                  pack.limits[item]
                    ? t('numberHint', { included: tp(`count.${item}`, { count: pack.limits[item] ?? 0 }), price: pack.extraText[item] ?? '' })
                    : t('numberHintNone', { price: pack.extraText[item] ?? '' })
                }
                defaultValue={String(startOf(item))}
                inputMode="numeric"
                dir="ltr"
                maxLength={4}
                autoComplete="off"
                onChange={(e) => setTyped((now) => ({ ...now, [item]: e.target.value }))}
              />
            ))}
          </div>
        </fieldset>
      ) : null}
      {pack ? (
        <p role="status" className="m-0 rounded-[10px] bg-surface-2 px-3 py-2 text-[13.5px]">
          {month !== null || year !== null
            ? t('price', {
                prices: [month !== null ? tp('month', { price: formatMoney(month, locale) }) : null, year !== null ? tp('year', { price: formatMoney(year, locale) }) : null]
                  .filter(Boolean)
                  .join(' · '),
              })
            : null}
          {month === null || year === null ? <span className="block text-muted">{t('priceOnRequest')}</span> : null}
        </p>
      ) : null}
      {over.length ? (
        <p className="m-0 text-[13px] font-semibold text-bad">
          {t('over', { items: new Intl.ListFormat(locale, { type: 'conjunction' }).format(over.map((item) => tp(`count.${item}`, { count: counts[item] }))) })}
        </p>
      ) : null}
      {pack?.leavesOut ? <p className="m-0 text-[13px] font-semibold">{t('leavesOut', { names: pack.leavesOut })}</p> : null}
    </div>
  );
}
