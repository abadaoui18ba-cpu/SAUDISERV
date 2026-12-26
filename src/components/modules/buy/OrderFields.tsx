'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { SubmitButton, TextArea } from '@/components/forms/fields';
import { Button, iconButtonClass } from '@/components/ui/Button';
import { DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { isLengthUnit, parseRiyals, type LengthUnit } from '@/domain/amounts';
import { addDays } from '@/domain/calendar';
import { holdsSeveral, isLineUnit, LINES_MAX, parseCount, PURCHASE_NOTE_MAX, totalsOf, unitsFor, type LineUnit } from '@/domain/modules/buy/order';
import { VAT_PERCENT } from '@/domain/order';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { GoodChoice, OrderForm } from '@/server/modules/buy/form';
import { Cell, ChoiceCell, LengthSwitch } from './Cell';

interface Row {
  key: number;
  good: string;
  name: string;
  unit: string;
  count: string;
  content: string;
  price: string;
}
const OTHER = 'other';
const NAME_MAX = 80;

/** What is ordered, from whom, and for when: a row for each thing, `good:0`, `count:0` and so on, with what it comes to as it is typed. */
export function OrderFields({ form, creditText }: { form: OrderForm; /** How each supplier is paid, by its id */ creditText: Record<string, string> }) {
  const t = useTranslations('buy.fields');
  const tu = useTranslations('buy.unitNames');
  const tc = useTranslations('buy.counted');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const goodOf = (key: string): GoodChoice | undefined => form.goods.find((g) => g.key === key);
  const nothing = (key: number): Row => ({ key, good: form.goods.length ? '' : OTHER, name: '', unit: form.goods.length ? '' : 'piece', count: '', content: '', price: '' });
  const [supplier, setSupplier] = useState(sent?.supplier ?? form.supplierId);
  const [lengths, setLengths] = useState<LengthUnit>(isLengthUnit(sent?.lengths) ? sent.lengths : 'm');
  const [day, setDay] = useState(sent?.expectedOn ?? form.expectedOn);
  const [rows, setRows] = useState<Row[]>(() => {
    const typed = sent
      ? Array.from({ length: LINES_MAX }, (_, i) => i).filter((i) => `good:${i}` in sent).map((i): Row => ({ key: i, good: sent[`good:${i}`] ?? '', name: sent[`name:${i}`] ?? '', unit: sent[`unit:${i}`] ?? '', count: sent[`count:${i}`] ?? '', content: sent[`content:${i}`] ?? '', price: sent[`price:${i}`] ?? '' }))
      : form.lines.map((l, i): Row => ({ key: i, ...l }));
    return typed.length ? typed : [nothing(0)];
  });
  const chosen = form.suppliers.find((s) => s.id === supplier);
  // Until somebody types another day, it is as many days as this supplier takes.
  const expected = day || addDays(form.today, chosen?.days ?? 3);
  const change = (key: number, what: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...what } : r)));

  /** A thing as it was last bought from this supplier: by the roll or the pack, what each held, and its price. */
  const choose = (key: number, good: string, from: string) => {
    const g = goodOf(good);
    const last = form.last[from]?.[good];
    const unit = last?.unit ?? (g ? unitsFor(g.kind, g.counted)[0] : 'piece') ?? 'piece';
    change(key, { good, name: '', unit, content: last?.content || (g?.kind === 'cloth' && lengths === 'm' ? g.roll : ''), price: last?.price ?? '' });
  };
  // A price nobody typed is the last one of whoever it is ordered from.
  const chooseSupplier = (next: string) => {
    setRows((all) => all.map((r) => (r.price === '' || r.price === form.last[supplier]?.[r.good]?.price ? { ...r, price: form.last[next]?.[r.good]?.price ?? '' } : r)));
    setSupplier(next);
  };

  const vat = chosen?.vat ? VAT_PERCENT : 0;
  const priced = rows.map((r) => ({ count: parseCount(r.count) ?? 0, price: parseRiyals(r.price) }));
  const totals = totalsOf(priced.filter((r) => r.count > 0), vat);
  const supplierError = state.errors?.supplier;
  const dayError = state.errors?.expectedOn;
  const anyLength = rows.some((r) => goodOf(r.good)?.kind === 'cloth');
  const shelf = form.retail && rows.some((r) => goodOf(r.good)?.kind === 'goods');
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1">
          <label htmlFor={`${id}-supplier`} className="text-xs font-semibold text-muted">
            {t('supplier')}
          </label>
          <select id={`${id}-supplier`} name="supplier" defaultValue={supplier} onChange={(e) => chooseSupplier(e.currentTarget.value)} aria-invalid={supplierError ? true : undefined} aria-describedby={`${id}-supplier-hint ${id}-supplier-error`} className={`${INPUT} cursor-pointer`}>
            <option value="">{t('chooseSupplier')}</option>
            {form.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {localName(locale, s.nameAr, s.nameEn)}
              </option>
            ))}
          </select>
          <p id={`${id}-supplier-hint`} className="m-0 text-[12.5px] text-muted">
            {chosen ? [chosen.sells ? isolate(chosen.sells) : null, creditText[chosen.id]].filter(Boolean).join(' · ') : null}
          </p>
          <FieldError id={`${id}-supplier-error`} error={supplierError} />
        </div>
        {form.branches.length > 1 ? (
          <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1">
            <label htmlFor={`${id}-branch`} className="text-xs font-semibold text-muted">
              {t('branch')}
            </label>
            <select id={`${id}-branch`} name="branch" defaultValue={sent?.branch ?? form.branchId} aria-describedby={shelf ? `${id}-branch-hint` : undefined} className={`${INPUT} cursor-pointer`}>
              {form.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {localName(locale, b.nameAr, b.nameEn)}
                </option>
              ))}
            </select>
            {shelf ? (
              <p id={`${id}-branch-hint`} className="m-0 text-[12.5px] text-muted">
                {t('branchShelf')}
              </p>
            ) : null}
          </div>
        ) : (
          <input type="hidden" name="branch" value={form.branchId} />
        )}
        <div className="flex min-w-0 flex-[1_1_170px] flex-col gap-1">
          <label htmlFor={`${id}-day`} className="text-xs font-semibold text-muted">
            {t('expectedOn')}
          </label>
          <input id={`${id}-day`} type="date" name="expectedOn" value={expected} min={form.today} max={form.latest} onChange={(e) => setDay(e.currentTarget.value)} aria-invalid={dayError ? true : undefined} aria-describedby={dayError ? `${id}-day-error` : undefined} className={INPUT} />
          <FieldError id={`${id}-day-error`} error={dayError} />
        </div>
        {anyLength ? <LengthSwitch value={lengths} onChange={setLengths} legend={t('lengths')} labels={{ m: t('metres'), yd: t('yards') }} /> : <input type="hidden" name="lengths" value={lengths} />}
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((row, i) => {
          const g = goodOf(row.good);
          const kind = row.good === OTHER ? 'other' : (g?.kind ?? null);
          const unit: LineUnit | null = isLineUnit(row.unit) ? row.unit : null;
          const units = kind ? unitsFor(kind, g?.counted ?? null) : [];
          const holds = kind !== null && unit !== null && holdsSeveral(kind, unit, g?.counted ?? null) && (kind === 'cloth' || g?.counted);
          const n = parseCount(row.count);
          const price = parseRiyals(row.price);
          const last = form.last[supplier]?.[row.good];
          const lastPrice = last?.price ? parseRiyals(last.price) : null;
          return (
            <li key={row.key} className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-start gap-3">
                {form.goods.length ? (
                  <ChoiceCell name={`good:${i}`} label={t('good')} value={row.good} onChange={(v) => choose(row.key, v, supplier)} className="flex-[2_1_220px]">
                    <option value="">{t('chooseGood')}</option>
                    {(['cloth', 'supply', 'goods'] as const).map((k) =>
                      form.goods.some((x) => x.kind === k) ? (
                        <optgroup key={k} label={t(k === 'cloth' ? 'cloths' : k === 'supply' ? 'supplies' : 'forSale')}>
                          {form.goods.filter((x) => x.kind === k).map((x) => (
                            <option key={x.key} value={x.key}>
                              {localName(locale, x.nameAr, x.nameEn)}
                            </option>
                          ))}
                        </optgroup>
                      ) : null,
                    )}
                    <option value={OTHER}>{t('other')}</option>
                  </ChoiceCell>
                ) : (
                  <input type="hidden" name={`good:${i}`} value={OTHER} />
                )}
                {kind === 'other' ? <Cell name={`name:${i}`} label={t('name')} value={row.name} onChange={(v) => change(row.key, { name: v })} text maxLength={NAME_MAX} className="flex-[2_1_200px]" /> : null}
                <Cell name={`count:${i}`} label={kind === 'cloth' ? t('rolls') : t('count')} value={row.count} onChange={(v) => change(row.key, { count: v })} className="w-[96px]" />
                {units.length > 1 ? (
                  <ChoiceCell key={row.good} name={`unit:${i}`} label={t('unit')} value={row.unit} onChange={(v) => change(row.key, { unit: v, content: '' })} className="w-[150px]">
                    {units.map((u) => (
                      <option key={u} value={u}>
                        {tu(u)}
                      </option>
                    ))}
                  </ChoiceCell>
                ) : (
                  <input type="hidden" name={`unit:${i}`} value={units[0] ?? row.unit} />
                )}
                {holds ? (
                  <Cell name={`content:${i}`} label={kind === 'cloth' ? t('rollLength') : t('holds', { unit: g?.counted ? tc(g.counted, { count: '' }).trim() : '' })} value={row.content} onChange={(v) => change(row.key, { content: v })} className="w-[120px]" />
                ) : null}
                <Cell
                  name={`price:${i}`}
                  label={t(vat ? 'priceBeforeVat' : 'price')}
                  value={row.price}
                  onChange={(v) => change(row.key, { price: v })}
                  className="w-[150px]"
                  hint={lastPrice !== null && price !== null && price !== lastPrice ? t(price > lastPrice ? 'priceUp' : 'priceDown', { last: formatMoney(lastPrice, locale) }) : undefined}
                />
                <div className="ms-auto flex items-center gap-2 self-end">
                  <output className="font-semibold [font-variant-numeric:tabular-nums]">{n && price !== null ? formatMoney(n * price, locale) : '—'}</output>
                  {rows.length > 1 ? (
                    <button type="button" onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))} aria-label={t('removeLine', { n: i + 1 })} title={t('removeLine', { n: i + 1 })} className={iconButtonClass('quiet')}>
                      <Icon name="x" size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length < LINES_MAX ? (
        <Button className="self-start" onClick={() => setRows((all) => [...all, nothing(Math.max(-1, ...all.map((r) => r.key)) + 1)])}>
          <Icon name="plus" size={16} />
          {t('addLine')}
        </Button>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <TextArea name="note" label={t('note')} optional hint={t('noteHint')} defaultValue={form.note} dir="auto" maxLength={PURCHASE_NOTE_MAX} />
        <div>
          <DefinitionList
            items={[
              ...(vat
                ? [
                    { key: 'net', term: t('net'), value: formatMoney(totals.net, locale) },
                    { key: 'vat', term: t('vat', { percent: vat }), value: formatMoney(totals.vat, locale) },
                  ]
                : []),
              { key: 'total', term: t('total'), value: formatMoney(totals.total, locale) },
            ]}
          />
          {totals.unpriced ? <p className="m-0 text-[12.5px] text-muted">{t('unpriced', { count: totals.unpriced })}</p> : null}
        </div>
      </div>
      <FormMessage />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="next" value="message">
          {t(form.number === null ? 'save' : 'saveAgain')}
        </SubmitButton>
        {form.number === null ? (
          <SubmitButton name="next" value="receive" variant="secondary">
            {t('saveAndReceive')}
          </SubmitButton>
        ) : null}
      </div>
    </>
  );
}
