import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { amountText, LINK, nameOf, priceText, STATE_INK, StateChip, type RetailT } from '@/components/modules/retail/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card, CardTable, DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { managesProducts, sellsProducts } from '@/domain/modules/retail/access';
import { OFF_REASONS } from '@/domain/modules/retail/sale';
import { orderNumber, purchaseNumber } from '@/domain/order';
import { formatDateTime, formatDay, formatMoney, signedMoney } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';
import { itemView, type ItemView } from '@/server/modules/retail/one';
import { requireModule } from '@/server/viewer';
import { moveAction, saveCostAction, writeOffAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('title') };
}

const DONE = ['saved', 'cost', 'costPast', 'moved', 'off', 'in'] as const;
type Search = Partial<Record<'done' | 'n' | 'differed', string | string[]>>;
type Shelf = ItemView['sizes'][number]['shelves'][number];

/** An item: its sizes in each branch, what it costs and earns, moving it between branches, writing it off, and what happened to it. */
export default async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const [{ id }, search, locale, t] = await Promise.all([params, searchParams, getLocale(), getTranslations('retail')]);
  const item = await itemView(viewer, id);
  if (!item) notFound();
  const owner = managesProducts(viewer.role), done = DONE.find((d) => d === search.done), sizes = item.sizes.filter((s) => s.active), metre = item.unit === 'metre';
  const one = sizes.length === 1 && sizes[0]?.label === null, whole = (typed: string | string[] | undefined) => (typeof typed === 'string' && /^\d{1,9}$/.test(typed) ? Number(typed) : 0);
  const branches = item.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }));
  const sizeOptions = sizes.map((s) => ({ value: s.id, label: s.label ?? t('item.noSize') }));
  const pickSize = one ? <input type="hidden" name="size" value={sizes[0]!.id} /> : <SelectField name="size" label={t('item.move.size')} options={[{ value: '', label: '—' }, ...sizeOptions]} defaultValue="" className="flex-[1_1_120px]" />;
  const quantity = <TextField name="quantity" label={t(metre ? 'item.metres' : 'item.quantity')} inputMode="decimal" dir="ltr" maxLength={9} autoComplete="off" className="flex-[1_1_100px]" />;
  return (
    <>
      <BackLink href="/products" label={t('title')} />
      <PageHeader
        title={localName(locale, item.nameAr, item.nameEn)}
        subtitle={`${t(`groups.${item.group}`)} · ${priceText(item.price, item.unit, locale, t)}${item.min !== null ? ` · ${t('item.min', { amount: amountText(item.min, item.unit, locale) })}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StateChip sizes={sizes} active={item.active} t={t} />
            {owner ? <ButtonLink href={`/products/${item.id}/edit`}><Icon name="edit" size={16} />{t('item.edit')}</ButtonLink> : null}
            {item.active ? <ButtonLink href={`/products/sell?item=${item.id}`} variant="primary"><Icon name="store" size={16} />{t('item.sell')}</ButtonLink> : null}
          </div>
        }
      />
      {done ? <Note tone="good" icon="check"><span role="status">{t(`done.${done}`)}</span></Note> : null}
      {search.done === 'counted' ? <Note tone="good" icon="check"><span role="status">{t('done.counted', { count: whole(search.n), differed: whole(search.differed) })}</span></Note> : null}
      {item.active ? null : <Note tone="info">{t('item.stopped')}</Note>}
      {/* On a phone the movements come last: they are the longest. */}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] wide:grid-rows-[auto_1fr]">
        <Shelves item={item} locale={locale} t={t} />
        <div className="flex min-w-0 flex-col gap-4 wide:col-start-2 wide:row-span-2 wide:row-start-1">
          {item.cost ? <Cost item={item} cost={item.cost} locale={locale} t={t} /> : null}
          {item.active && item.branches.length > 1 && sizes.length ? (
            <Card title={t('item.move.title')} titleId="move">
              <ActionForm action={moveAction.bind(null, item.id, metre)} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start gap-3">
                  {pickSize}
                  <SelectField name="from" label={t('item.move.from')} options={branches} defaultValue={branches[0]?.value} className="flex-[1_1_140px]" />
                  <SelectField name="to" label={t('item.move.to')} options={branches} defaultValue={branches[1]?.value} className="flex-[1_1_140px]" />
                  {quantity}
                </div>
                <FormMessage />
                <SubmitButton variant="secondary" className="self-start">{t('item.move.save')}</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
          {owner && sizes.length ? (
            <Card title={t('item.off.title')} titleId="off">
              <p className="m-0 text-muted">{t('item.off.lead')}</p>
              <ActionForm action={writeOffAction.bind(null, item.id, metre)} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start gap-3">
                  {pickSize}
                  {item.branches.length > 1 ? <SelectField name="from" label={t('branch')} options={branches} defaultValue={branches[0]?.value} className="flex-[1_1_140px]" /> : <input type="hidden" name="from" value={branches[0]?.value ?? ''} />}
                  {quantity}
                  <SelectField name="reason" label={t('item.off.reason')} options={[{ value: '', label: '—' }, ...OFF_REASONS.map((r) => ({ value: r, label: t('item.moves.reasons', { reason: r }) }))]} defaultValue="" className="flex-[1_1_160px]" />
                </div>
                <FormMessage />
                <SubmitButton variant="danger" className="self-start">{t('item.off.save')}</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
        </div>
        <Moves item={item} locale={locale} t={t} />
      </div>
    </>
  );
}

/** What each branch has of a size, on a phone. */
function Stock({ shelves, many, said }: { shelves: (Shelf & { name: string })[]; many: boolean; said: (x: Shelf) => string }) {
  return (
    <span className="flex min-w-0 flex-wrap gap-x-4">
      {shelves.map((x) => <span key={x.branchId}>{many ? <span className="text-muted">{isolate(x.name)} </span> : null}<b className={STATE_INK[x.state]}>{said(x)}</b></span>)}
    </span>
  );
}

/** Each size in each branch, with what is on its way: a table on a computer, a row a size on a phone. */
function Shelves({ item, locale, t }: { item: ItemView; locale: string; t: RetailT }) {
  const amount = (n: number) => amountText(n, item.unit, locale), said = (x: Shelf) => (x.known ? amount(x.has) : t('states.unknown'));
  // A workshop is there only once something is kept in it.
  const kept = item.branches.filter((b) => b.showroom || item.sizes.some((s) => s.shelves.some((x) => x.branchId === b.id && x.known)));
  const branches = kept.length ? kept : item.branches, many = branches.length > 1;
  const rows = item.sizes.map((s) => ({ ...s, shelves: branches.map((b) => ({ ...s.shelves.find((x) => x.branchId === b.id)!, name: localName(locale, b.nameAr, b.nameEn) })) }));
  const more = (s: ItemView['sizes'][number]) => (
    <>
      {s.code ? <small className="block text-[12.5px] font-normal text-muted">{t('item.code', { code: ltr(s.code) })}</small> : null}
      {s.coming.map((c, i) => (
        <small key={i} className="block text-[12.5px] font-normal text-info">
          {t('item.comingFrom', { amount: c.quantity === null ? String(c.count) : amount(c.quantity), number: isolate(ltr(purchaseNumber(c.number))), date: c.expectedOn ? formatDay(c.expectedOn, locale) : '—' })}
        </small>
      ))}
    </>
  );
  return (
    <Card
      title={t('item.has')}
      titleId="shelves"
      actions={
        item.active ? (
          <span className="flex flex-wrap gap-1.5">
            <ButtonLink href={`/products/count?item=${item.id}`} size="sm" variant="quiet">{t('actions.count')}</ButtonLink>
            <ButtonLink href={`/products/in?item=${item.id}`} size="sm" variant="quiet">{t('actions.in')}</ButtonLink>
          </span>
        ) : null
      }
    >
      <div className="max-wide:hidden">
        <CardTable label={t('item.sizes')}>
          <table className="k-table min-w-0!">
            <thead>
              <tr>
                <th scope="col">{t('item.columns.size')}</th>
                {branches.map((b) => <th key={b.id} scope="col" className="n">{many ? localName(locale, b.nameAr, b.nameEn) : t('item.has')}</th>)}
                <th scope="col">{t('columns.state')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={s.active ? undefined : 'text-muted'}>
                  <th scope="row"><b>{s.label ?? t('item.noSize')}</b>{more(s)}</th>
                  {s.shelves.map((x) => <td key={x.branchId} className={`n ${STATE_INK[x.state]}`}>{said(x)}</td>)}
                  <td><StateChip sizes={[s]} active={s.active} t={t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardTable>
      </div>
      <ul className="m-0 flex list-none flex-col p-0 wide:hidden">
        {rows.map((s) => (
          <li key={s.id} className={`flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 ${s.active ? '' : 'text-muted'}`}>
            <span className="flex items-start justify-between gap-3">
              {s.label !== null || rows.length > 1 ? <b className="min-w-0">{s.label ?? t('item.noSize')}</b> : <Stock shelves={s.shelves} many={many} said={said} />}
              <StateChip sizes={[s]} active={s.active} t={t} />
            </span>
            {s.label !== null || rows.length > 1 ? <Stock shelves={s.shelves} many={many} said={said} /> : null}
            {more(s)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** What one costs the shop and what it left, the owner's; typed where nobody said it. */
function Cost({ item, cost, locale, t }: { item: ItemView; cost: NonNullable<ItemView['cost']>; locale: string; t: RetailT }) {
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale));
  return (
    <Card title={t('item.cost.title')} titleId="cost">
      {cost.each === null ? (
        <p className="m-0 text-muted">{t('item.cost.unknown')}</p>
      ) : (
        <DefinitionList
          items={[
            { key: 'each', term: `${t('item.cost.each', { unit: item.unit })} · ${t(cost.byHand ? 'item.cost.typed' : 'item.cost.average')}`, value: `${money(cost.each)}${cost.vat ? ` · ${t('earned.beforeVat')}` : ''}` },
            ...(cost.earned === null ? [] : [{ key: 'earned', term: t('item.cost.earned', { unit: item.unit }), value: <b className={cost.earned < 0 ? 'text-bad' : 'text-good'}>{money(cost.earned)}</b> }]),
          ]}
        />
      )}
      <ActionForm action={saveCostAction.bind(null, item.id)} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <TextField name="cost" label={t('item.cost.field', { unit: item.unit, vat: cost.vat ? 'yes' : 'no' })} defaultValue={cost.typed} inputMode="decimal" dir="ltr" maxLength={10} autoComplete="off" className="flex-[1_1_140px]" />
          <SubmitButton variant="secondary">{t('item.cost.save')}</SubmitButton>
        </div>
        {cost.used ? <CheckboxField name="past" label={t('item.cost.past')} hint={t('item.cost.pastHint')} /> : null}
        <FormMessage />
      </ActionForm>
    </Card>
  );
}

/** What happened to it, the latest first. */
function Moves({ item, locale, t }: { item: ItemView; locale: string; t: RetailT }) {
  const many = item.branches.length > 1, sized = item.sizes.length > 1;
  return (
    <Card title={t('item.moves.title')} titleId="moves">
      {item.moves.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {item.moves.map((m) => {
            const to = m.kind === 'moved' && m.other ? (m.quantity > 0 ? t('item.moves.fromBranch', { branch: nameOf(m.other, locale) }) : t('item.moves.toBranch', { branch: nameOf(m.other, locale) })) : null;
            const about = [to, m.reason ? t('item.moves.reasons', { reason: m.reason }) : null, m.ref ? ltr(m.ref) : null].filter(Boolean).join(' · ');
            return (
              <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-line py-2 last:border-b-0">
                <span className="min-w-0">
                  <b>{t('item.moves.kinds', { kind: m.kind })}</b>
                  {sized && m.label ? ` · ${m.label}` : ''}{many ? ` · ${nameOf(m.branch, locale)}` : ''}
                  <small className="block text-[12.5px] text-muted">
                    {formatDateTime(m.at, locale)}{m.staff ? ` · ${nameOf(m.staff, locale)}` : ''}{about ? ` · ${about}` : ''}
                    {m.sale !== null ? <> · <Link href={`/orders/${m.sale}`} prefetch={false} className={LINK}><bdi dir="ltr">{orderNumber(m.sale)}</bdi></Link></> : null}
                  </small>
                </span>
                <b className={`[font-variant-numeric:tabular-nums] ${m.quantity > 0 ? 'text-good' : ''}`}>{amountText(m.quantity, item.unit, locale, true)}</b>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('item.moves.none')}</p>
      )}
    </Card>
  );
}
