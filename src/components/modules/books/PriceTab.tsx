'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { INPUT } from '@/components/forms/CellField';
import { Tape } from '@/components/orders/Tape';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { parseRiyals } from '@/domain/amounts';
import { costingOf, FAIR_SHARE, leavesOf, marginTone } from '@/domain/modules/books/price';
import { toLatinDigits } from '@/domain/phone';
import { formatMetres, formatMoney, formatMonth, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';

export interface PriceFrom {
  registered: boolean;
  cloths: { id: string; name: string; metre: number }[];
  work: number | null;
  month: string | null;
  pieces: number;
  fixed: number | null;
  /** The month's products left something, which came off its fixed costs first */
  goods: boolean;
}

const riyals = (halalas: number | null) => (halalas === null ? '' : String(halalas / 100));
const read = (typed: string) => (/^\s*[0٠]*\s*$/.test(typed) ? 0 : (parseRiyals(typed) ?? 0));
const number = (typed: string) => Number(toLatinDigits(typed).replace(/[,٬]/g, '').replace('٫', '.')) || 0;

type Field = 'metre' | 'metres' | 'supplies' | 'work' | 'fixed' | 'price' | 'quantity';

/** What a thobe costs and what to ask for it, worked out as it is typed (decision 466). It changes nothing in the shop. */
export function PriceTab({ from }: { from: PriceFrom }) {
  const t = useTranslations('books'), locale = useLocale(), id = useId(), first = from.cloths[0];
  const [typed, setTyped] = useState<Record<Field, string>>({ metre: riyals(first?.metre ?? null), metres: '3.5', supplies: '', work: riyals(from.work), fixed: riyals(from.fixed), price: '', quantity: '1' });
  const cm = Math.round(number(typed.metres) * 100), fixed = read(typed.fixed), quantity = Math.max(1, Math.floor(number(typed.quantity)) || 1);
  const c = costingOf({ metre: read(typed.metre), cm, supplies: read(typed.supplies), work: read(typed.work), fixed, vat: from.registered });
  const price = read(typed.price) || c.fair, leaves = leavesOf(price, c, fixed, from.registered), tone = leaves.after < 0 ? 'bad' : marginTone(leaves.share);
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), month = from.month ? formatMonth(from.month, locale) : '';
  const field = (name: Field, label: string, hint?: string, width = '') => (
    <div className={`flex min-w-0 flex-col gap-1 ${width}`}>
      <label htmlFor={`${id}-${name}`} className="text-xs font-semibold text-muted">{label}</label>
      <input
        id={`${id}-${name}`} value={typed[name]} onChange={(e) => setTyped({ ...typed, [name]: e.currentTarget.value })} inputMode={name === 'quantity' ? 'numeric' : 'decimal'} dir="ltr" autoComplete="off" maxLength={12} className={INPUT}
        placeholder={name === 'price' ? riyals(c.fair) : undefined} aria-describedby={hint ? `${id}-${name}-hint` : undefined}
      />
      {hint ? <p id={`${id}-${name}-hint`} className="m-0 text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
  return (
    <div className="grid items-start gap-4 wide:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t('price.thobe')} titleId="thobe">
          <div className="grid gap-4 wide:grid-cols-2">
            {from.cloths.length ? (
              <div className="flex min-w-0 flex-col gap-1 wide:col-span-2">
                <label htmlFor={`${id}-cloth`} className="text-xs font-semibold text-muted">{t('price.cloth')}</label>
                <select
                  id={`${id}-cloth`} defaultValue={first?.id} className={`${INPUT} cursor-pointer`}
                  onChange={(e) => { const chosen = from.cloths.find((x) => x.id === e.currentTarget.value); if (chosen) setTyped({ ...typed, metre: riyals(chosen.metre) }); }}
                >
                  {from.cloths.map((x) => <option key={x.id} value={x.id}>{t('price.clothOption', { name: x.name, amount: money(x.metre) })}</option>)}
                  <option value="">{t('price.clothOther')}</option>
                </select>
              </div>
            ) : null}
            {field('metre', t('price.metre'))}
            {field('metres', t('price.metres'))}
            {field('supplies', t('price.supplies'))}
            {field('work', t('price.work'), from.work !== null && from.month ? t('price.workHint', { month }) : undefined)}
            {field('fixed', t('price.fixed'), from.month ? t('price.fixedHint', { month, pieces: t('pieces', { count: from.pieces }), goods: from.goods ? 'yes' : 'no' }) : t('price.fixedNone'))}
            {field('quantity', t('price.quantity'))}
            {field('price', t(from.registered ? 'price.price' : 'price.pricePlain'), t('price.priceHint'), 'wide:col-span-2')}
          </div>
        </Card>
        <Card title={t('price.costs')} titleId="costs">
          <DefinitionList
            items={[
              { key: 'cloth', term: t('price.clothRow', { metres: isolate(formatMetres(cm, locale)), amount: isolate(money(read(typed.metre))) }), value: money(c.cloth) }, { key: 'supplies', term: t('price.supplies'), value: money(read(typed.supplies)) },
              { key: 'work', term: t('price.work'), value: money(read(typed.work)) }, { key: 'direct', term: <b className="text-ink">{t('price.direct')}</b>, value: <b>{money(c.direct)}</b> }, { key: 'fixed', term: t('price.fixed'), value: money(fixed) },
            ]}
          />
        </Card>
      </div>
      <Card title={t('price.theprice')} titleId="price">
        <div aria-live="polite" className="flex flex-col gap-3">
          <KpiList label={t('price.theprice')}>
            <Kpi label={t('price.floor')} value={money(c.floor)} sub={t('price.floorWhat')} />
            <Kpi label={t('price.fair')} value={money(c.fair)} sub={t('price.fairWhat', { n: Math.round(FAIR_SHARE * 100) })} tone="good" />
          </KpiList>
          <DefinitionList
            items={[
              { key: 'price', term: t(read(typed.price) ? 'price.tested' : 'price.proposed'), value: money(price) },
              ...(from.registered ? [{ key: 'tax', term: t('price.tax'), value: signedMoney(-leaves.vat, locale) }] : []),
              { key: 'before', term: t('price.before'), value: money(leaves.before) },
              { key: 'after', term: <b className="text-ink">{t('price.after')}</b>, value: <b className={tone === 'bad' ? 'text-bad' : tone === 'late' ? 'text-late' : 'text-good'}>{money(leaves.after)}</b> },
              ...(quantity > 1 ? [{ key: 'all', term: t('price.onAll', { pieces: t('pieces', { count: quantity }) }), value: money(leaves.after * quantity) }] : []),
            ]}
          />
          <Tape value={leaves.share / 100} tone={tone} label={t('price.ofPrice', { n: leaves.share })} />
          <p className="m-0 text-[12.5px] text-muted">{t('price.ofPrice', { n: leaves.share })}</p>
          {leaves.after < 0 ? <Note>{t('price.losing', { amount: isolate(money(c.floor)) })}</Note> : null}
          {quantity >= 10 && leaves.after >= 0 ? <Note tone="info">{t('price.bulk', { amount: isolate(money(c.floor)) })}</Note> : null}
        </div>
        <p className="m-0 text-[12.5px] text-muted">{t('price.note')}</p>
      </Card>
    </div>
  );
}
