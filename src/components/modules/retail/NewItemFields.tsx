'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { SubmitButton } from '@/components/forms/fields';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { GOODS_NAME_MAX, GOODS_UNITS, sizesInput } from '@/domain/modules/retail/item';
import { GOODS_GROUPS, OWN_ITEMS_MAX, READY_ITEMS, type GoodsGroup } from '@/domain/modules/retail/ready';
import { localName } from '@/i18n/text';
import { IN_REACH } from './text';

/**
 * What the shop sells, ticked in the ready list or typed as its own: each with its price, its sizes and, if the owner
 * wants, what it costs. An item ticked has its fields under it, named after it: `price:shemagh`, `sizes:o3`.
 */
export function NewItemFields({ groups, units, have, vat }: { groups: Record<GoodsGroup, string>; units: Record<string, string>; /** The ready items it has already, with where they are */ have: Record<string, { href: string; label: string }>; vat: boolean }) {
  const t = useTranslations('retail.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values ?? {};
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(READY_ITEMS.map((r) => r.key).filter((k) => sent[`pick:${k}`] === 'on' && !have[k])));
  const [own, setOwn] = useState<number[]>(() => Array.from({ length: OWN_ITEMS_MAX }, (_, i) => i).filter((i) => `other:o${i}` in sent));
  // The one just asked for: its name is where the typing goes on.
  const [fresh, setFresh] = useState<number | null>(null);
  const free = Array.from({ length: OWN_ITEMS_MAX }, (_, i) => i).find((i) => !own.includes(i));
  const addOwn = () => {
    if (free === undefined) return;
    setOwn((all) => [...all, free]);
    setFresh(free);
  };
  const count = picked.size + own.length;
  const toggle = (key: string) => setPicked((all) => {
    const next = new Set(all);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  return (
    <>
      {free !== undefined ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button onClick={addOwn}><Icon name="plus" size={16} />{t('other')}</Button>
          <span className="text-muted">{t('otherHint')}</span>
        </div>
      ) : null}
      {GOODS_GROUPS.filter((g) => g !== 'other').map((group) => (
        <Card key={group} title={groups[group]} titleId={`${id}-${group}`}>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-x-4 gap-y-1 p-0">
            {READY_ITEMS.filter((r) => r.group === group).map((r) => {
              const name = localName(locale, r.nameAr, r.nameEn), taken = have[r.key], on = picked.has(r.key);
              return (
                <li key={r.key} className={`flex min-w-0 flex-col gap-2 rounded-lg border px-2 ${on ? 'border-line bg-surface-2 pt-1 pb-3' : 'border-transparent'}`}>
                  {taken ? (
                    <span className="flex min-h-10 items-center gap-2.5 max-wide:min-h-11">
                      <Icon name="check" size={18} className="flex-none text-good" />
                      <a href={taken.href} className="min-w-0 font-semibold text-inherit underline decoration-line underline-offset-[3px]">{name}</a>
                      <small className="text-[12.5px] text-muted">{taken.label}</small>
                    </span>
                  ) : (
                    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold max-wide:min-h-11">
                      <input type="checkbox" name={`pick:${r.key}`} checked={on} onChange={() => toggle(r.key)} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
                      {name}
                    </label>
                  )}
                  {on && !taken ? <Details name={r.key} label={name} sizes={sizesInput(r.sizes)} vat={vat} /> : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
      <Card title={groups.other} titleId={`${id}-own`}>
        {own.map((i, at) => (
          <div key={i} role="group" aria-label={own.length > 1 ? `${t('other')} ${at + 1}` : t('other')} className="flex flex-col gap-3 rounded-lg border border-line p-3">
            <input type="hidden" name={`other:o${i}`} value="1" />
            <div className="flex items-center justify-between gap-3">
              <b>{t('other')}</b>
              <Button variant="quiet" size="sm" onClick={() => setOwn((all) => all.filter((x) => x !== i))} aria-label={t('removeOther')}><Icon name="x" size={15} /></Button>
            </div>
            <div className="flex flex-wrap gap-3">
              <Field name={`nameAr:o${i}`} label={t('nameAr')} max={GOODS_NAME_MAX} text focus={fresh === i} className="flex-[2_1_200px]" />
              <Field name={`nameEn:o${i}`} label={t('nameEn')} max={GOODS_NAME_MAX} text className="flex-[2_1_200px]" />
              <Choice name={`group:o${i}`} label={t('group')} options={GOODS_GROUPS.map((g) => ({ value: g, label: groups[g] }))} value="other" />
              <Choice name={`unit:o${i}`} label={t('unit')} options={GOODS_UNITS.map((u) => ({ value: u, label: units[u] ?? u }))} value="piece" />
            </div>
            <Details name={`o${i}`} label="" sizes="" vat={vat} />
          </div>
        ))}
        {free !== undefined ? (
          <Button onClick={addOwn} className="self-start"><Icon name="plus" size={16} />{t(own.length ? 'addOther' : 'other')}</Button>
        ) : null}
      </Card>
      <FormMessage />
      <SubmitButton className={count ? IN_REACH : 'self-start'}>{count ? t('addItems', { count }) : t('addNone')}</SubmitButton>
    </>
  );
}

/** Its price, its sizes and what it costs. `label` is its name, for the ready items whose name isn't typed. */
function Details({ name, label, sizes, vat }: { name: string; label: string; sizes: string; vat: boolean }) {
  const t = useTranslations('retail.fields');
  const of = (what: string) => (label ? `${what} · ${label}` : undefined);
  return (
    <div className="flex flex-wrap gap-3">
      <Field name={`price:${name}`} label={t(vat ? 'priceVat' : 'price')} aria={of(t(vat ? 'priceVat' : 'price'))} max={10} className="flex-[1_1_110px]" />
      <Field name={`sizes:${name}`} label={t('sizes')} aria={of(t('sizes'))} hint={t('sizesHint')} value={sizes} max={400} text className="flex-[3_1_220px]" />
      <Field name={`cost:${name}`} label={t('cost')} aria={of(t('cost'))} hint={t('costHint', { vat: vat ? 'yes' : 'no' })} max={10} className="flex-[1_1_150px]" />
    </div>
  );
}

function Field({ name, label, aria, hint, value = '', max, text = false, focus = false, className }: { name: string; label: string; aria?: string; hint?: string; value?: string; max: number; text?: boolean; /** Typed in as soon as it is there */ focus?: boolean; className?: string }) {
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[name];
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      <label htmlFor={id} className="text-xs font-semibold text-muted">{label}</label>
      <input
        id={id} name={name} defaultValue={state.values?.[name] ?? value} aria-label={aria} inputMode={text ? 'text' : 'decimal'} dir={text ? 'auto' : 'ltr'} autoComplete="off" autoFocus={focus} maxLength={max}
        aria-invalid={error ? true : undefined} aria-describedby={[error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined} className={INPUT}
      />
      {hint ? <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">{hint}</p> : null}
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

function Choice({ name, label, options, value }: { name: string; label: string; options: { value: string; label: string }[]; value: string }) {
  const { state } = useActionForm();
  const id = useId();
  return (
    <div className="flex min-w-0 flex-[1_1_140px] flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-muted">{label}</label>
      <select id={id} name={name} defaultValue={state.values?.[name] ?? value} className={`${INPUT} cursor-pointer`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
