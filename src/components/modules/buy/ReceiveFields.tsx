'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { ClothName } from '@/components/studio/Swatch';
import { Note } from '@/components/ui/Note';
import { isLengthUnit, LOT_MAX, metresInput, parseLength, quantityInput, type LengthUnit } from '@/domain/amounts';
import { BILL_NUMBER_MAX } from '@/domain/modules/buy/account';
import { parseCount, ROLLS_AT_ONCE, vatOn } from '@/domain/modules/buy/order';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { ReceiveLine, ReceivePage } from '@/server/modules/buy/goods';
import { Cell, LengthSwitch } from './Cell';

interface Came {
  count: string;
  content: string;
  rolls: { length: string; lot: string }[];
}

/**
 * What came of an order: how many of each thing, every roll with its own length and dye lot, and the
 * supplier's invoice when it came along. A roll starts as long as it was ordered, so only those that
 * differ are typed.
 */
export function ReceiveFields({ page, owner }: { page: ReceivePage; owner: boolean }) {
  const t = useTranslations('buy.fields');
  const tc = useTranslations('buy.counted');
  const tu = useTranslations('buy.units');
  const locale = useLocale();
  const { state } = useActionForm();
  const sent = state.values;
  const [lengths, setLengths] = useState<LengthUnit>(isLengthUnit(sent?.lengths) ? sent.lengths : 'm');
  const usual = (l: ReceiveLine, unit: LengthUnit) => (l.content !== null && unit === 'm' ? metresInput(l.content) : '');
  const [came, setCame] = useState<Record<string, Came>>(() =>
    Object.fromEntries(
      page.lines.map((l): [string, Came] => {
        const count = sent ? (sent[`count:${l.id}`] ?? '') : String(Math.min(l.toCome, ROLLS_AT_ONCE));
        const n = Math.min(parseCount(count) ?? 0, ROLLS_AT_ONCE);
        const rolls = l.asks === 'rolls' ? Array.from({ length: n }, (_, i) => ({ length: sent ? (sent[`length:${l.id}:${i}`] ?? '') : usual(l, 'm'), lot: sent?.[`lot:${l.id}:${i}`] ?? '' })) : [];
        return [l.id, { count, content: sent ? (sent[`content:${l.id}`] ?? '') : l.asks === 'content' && l.content !== null ? quantityInput(l.content) : '', rolls }];
      }),
    ),
  );
  const [exchange, setExchange] = useState(sent?.exchange === 'on');
  const change = (id: string, what: Partial<Came>) => setCame((all) => ({ ...all, [id]: { ...(all[id] ?? { count: '', content: '', rolls: [] }), ...what } }));

  /** As many rows as rolls came: another one starts like the last. */
  const setCount = (l: ReceiveLine, count: string) => {
    const now = came[l.id]?.rolls ?? [];
    const n = Math.min(parseCount(count) ?? 0, ROLLS_AT_ONCE);
    const more = now.at(-1) ?? { length: usual(l, lengths), lot: '' };
    change(l.id, l.asks === 'rolls' && count.trim() ? { count, rolls: Array.from({ length: n }, (_, i) => now[i] ?? { ...more }) } : { count });
  };
  const setRoll = (id: string, i: number, what: Partial<Came['rolls'][number]>) => change(id, { rolls: (came[id]?.rolls ?? []).map((r, j) => (j === i ? { ...r, ...what } : r)) });
  // A length nobody typed is the one that was ordered, in metres.
  const chooseLengths = (unit: LengthUnit) => {
    setCame((all) => Object.fromEntries(page.lines.map((l) => [l.id, { ...(all[l.id] ?? { count: '', content: '', rolls: [] }), rolls: (all[l.id]?.rolls ?? []).map((r) => (!r.length || r.length === usual(l, 'm') ? { ...r, length: usual(l, unit) } : r)) }])));
    setLengths(unit);
  };

  const cloths = page.lines.filter((l) => l.asks === 'rolls');
  const metres = cloths.flatMap((l) => came[l.id]?.rolls ?? []).reduce((sum, r) => sum + (parseLength(r.length, lengths) ?? 0), 0);
  // What their invoice should come to, by the order's own prices.
  const counts = page.lines.map((l) => ({ l, n: parseCount(came[l.id]?.count ?? '') ?? 0 }));
  const net = counts.reduce((sum, { l, n }) => sum + n * (l.price ?? 0), 0);
  const unpriced = counts.some(({ l, n }) => n > 0 && l.price === null);
  const expected = net + vatOn(net, page.vatPercent);
  const invoice = !exchange && !page.ahead;
  const nothing = counts.every(({ n }) => n === 0);
  const kept = page.lines.filter((l) => l.kept);
  const submit = nothing ? 'receiveNothing' : !kept.length ? 'receivePlain' : kept.every((l) => l.kind === 'goods') ? 'receiveShelf' : 'receive';
  return (
    <>
      {cloths.length ? (
        <>
          <Note tone="info">
            <b>{t('whyRolls')}</b>
            <span className="block font-normal">{t('whyRollsBody')}</span>
          </Note>
          <LengthSwitch value={lengths} onChange={chooseLengths} legend={t('lengths')} labels={{ m: t('metres'), yd: t('yards') }} />
        </>
      ) : (
        <input type="hidden" name="lengths" value={lengths} />
      )}
      {page.lines.map((l) => {
        const c = came[l.id] ?? { count: '', content: '', rolls: [] };
        const asked = [t('ordered', { goods: tu(l.unit, { count: l.count }) }), l.toCome === l.count ? null : t('stillToCome', { goods: tu(l.unit, { count: l.toCome }) })].filter(Boolean).join(' · ');
        const lots = new Set(c.rolls.map((r) => r.lot));
        return (
          <section key={l.id} aria-label={localName(locale, l.nameAr, l.nameEn)} className="flex flex-col gap-3 rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-[1_1_200px] font-semibold">
                {l.kind === 'cloth' ? (
                  <ClothName cloth={l} locale={locale} sub={asked} />
                ) : (
                  <span className="flex flex-col">
                    <bdi>{localName(locale, l.nameAr, l.nameEn)}</bdi>
                    <small className="text-[12.5px] font-normal text-muted">{asked}</small>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <Cell name={`count:${l.id}`} label={l.asks === 'rolls' ? t('rollsCame') : t('came')} value={c.count} onChange={(v) => setCount(l, v)} className="w-[110px]" />
                {l.asks === 'content' && l.counted ? <Cell name={`content:${l.id}`} label={t('holds', { unit: tc(l.counted, { count: '' }).trim() })} value={c.content} onChange={(v) => change(l.id, { content: v })} className="w-[130px]" /> : null}
                {l.asks === 'rolls' && c.rolls.length > 1 ? (
                  <div className="w-[170px]">
                    {/* Typed once for rolls of one lot; not sent itself. */}
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-muted">{t('oneLot')}</span>
                      <input
                        value={lots.size === 1 ? (c.rolls[0]?.lot ?? '') : ''}
                        onChange={(e) => { const lot = e.currentTarget.value; change(l.id, { rolls: c.rolls.map((r) => ({ ...r, lot })) }); }}
                        dir="ltr"
                        autoComplete="off"
                        maxLength={LOT_MAX}
                        placeholder={lots.size > 1 ? t('severalLots') : undefined}
                        className="min-h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted max-wide:min-h-11 max-wide:text-base"
                      />
                    </label>
                  </div>
                ) : null}
              </div>
            </div>
            {l.asks === 'rolls' && c.rolls.length ? (
              <ol className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-x-4 gap-y-2 p-0">
                {c.rolls.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="min-w-6 pt-2.5 text-end text-[12.5px] text-muted [font-variant-numeric:tabular-nums]">{i + 1}</span>
                    <Cell name={`length:${l.id}:${i}`} label={t(i ? 'rollLengthOf' : 'rollLength', { n: i + 1 })} quiet={i > 0} value={r.length} onChange={(v) => setRoll(l.id, i, { length: v })} className="w-[96px]" />
                    <Cell name={`lot:${l.id}:${i}`} label={t(i ? 'lotOf' : 'lot', { n: i + 1 })} quiet={i > 0} text value={r.lot} onChange={(v) => setRoll(l.id, i, { lot: v })} maxLength={LOT_MAX} className="flex-1" />
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        );
      })}
      {cloths.length && metres ? <p className="m-0 font-semibold">{t('metresCame', { metres: isolate(formatMetres(metres, locale)) })}</p> : null}
      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="mb-1 p-0 text-[15px] font-bold">{t('invoice')}</legend>
        {page.ahead ? <p className="m-0">{t('invoiceAhead', { number: page.ahead.number ? isolate(page.ahead.number) : '—' })}</p> : null}
        {page.exchange ? (
          <div onChange={(e) => setExchange((e.target as HTMLInputElement).checked)}>
            <CheckboxField name="exchange" label={t('exchange')} hint={t('exchangeHint')} defaultChecked={exchange} />
          </div>
        ) : null}
        {invoice ? (
          <>
            <p className="m-0 text-muted">{t(owner ? 'invoiceHow' : 'invoiceHowCutter')}</p>
            <div className="grid items-start gap-4 wide:grid-cols-3">
              <TextField name="theirNumber" label={t('theirNumber')} optional dir="ltr" autoComplete="off" maxLength={BILL_NUMBER_MAX} hint={t('theirNumberHint')} />
              {owner ? (
                <>
                  <TextField name="billTotal" label={t(page.supplier.vat ? 'billTotalVat' : 'billTotal')} optional dir="ltr" inputMode="decimal" autoComplete="off" maxLength={14} hint={net && !unpriced ? t('billExpected', { amount: formatMoney(expected, locale) }) : undefined} />
                  <TextField name="billDay" label={t('billDay')} type="date" defaultValue={page.today} max={page.today} />
                </>
              ) : null}
            </div>
          </>
        ) : null}
      </fieldset>
      <FormMessage />
      <SubmitButton className="self-start">{t(submit)}</SubmitButton>
    </>
  );
}
