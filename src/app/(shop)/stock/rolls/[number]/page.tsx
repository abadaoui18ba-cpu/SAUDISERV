import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { PURCHASE_LINK } from '@/components/modules/stock/Coming';
import { MoveAmount, MoveBrief, MoveChip, MoveReference } from '@/components/modules/stock/LogTab';
import { RollEnd } from '@/components/modules/stock/RollStrip';
import { Tape } from '@/components/orders/Tape';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { Rows } from '@/components/ui/Rows';
import { LOT_MAX } from '@/domain/amounts';
import { opensModule } from '@/domain/modules';
import { choosesCloth, keepsStock, seesCosts } from '@/domain/modules/stock/access';
import { OFF_REASONS } from '@/domain/modules/stock/cloth';
import { purchaseNumber } from '@/domain/order';
import { formatDateTime, formatDay, formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { rollPage } from '@/server/modules/stock/cloths';
import { requireModule } from '@/server/viewer';
import { changeRollAction, foundAction, writeOffAction } from '../../actions';

type Search = Partial<Record<'done' | 'cm' | 'print', string | string[]>>;

const numberIn = (segment: string): number | null => (/^[1-9]\d{0,8}$/.test(segment) ? Number(segment) : null);

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }): Promise<Metadata> {
  const number = numberIn((await params).number);
  return { title: number ? (await getTranslations('stock'))('roll', { number }) : undefined };
}

/** A roll: what is left on it and everything that moved on it. The code on its label opens this page. */
export default async function RollPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('stock');
  if (!choosesCloth(viewer.role)) notFound();
  const number = numberIn((await params).number);
  const [r, search, locale, t] = await Promise.all([number ? rollPage(viewer, number) : null, searchParams, getLocale(), getTranslations('stock')]);
  if (!r) notFound();
  const m = (cm: number) => formatMetres(cm, locale);
  const costs = seesCosts(viewer.role);
  const keeps = keepsStock(viewer.role);
  const name = localName(locale, r.nameAr, r.nameEn);
  const off = search.done === 'off' && typeof search.cm === 'string' && /^\d{1,6}$/.test(search.cm) ? Number(search.cm) : null;
  return (
    <>
      <BackLink href={`/stock/cloth/${r.clothId}`} label={name} />
      <PageHeader
        title={t('roll', { number: r.number })}
        subtitle={name}
        actions={
          keeps ? (
            // A plain link: the label is made when it is opened.
            <a href={`/stock/labels?rolls=${r.number}`} target="_blank" rel="noopener" className={buttonClass()}>
              <Icon name="print" />
              {t('rollPage.print')}
            </a>
          ) : null
        }
      />
      {search.print === 'failed' ? (
        <Note tone="bad">
          <span role="alert">{t('errors.labels')}</span>
        </Note>
      ) : null}
      {search.done === 'saved' || off !== null ? (
        <Note tone="good" icon="check">
          <span role="status">{off === null ? t('rollPage.saved') : t('rollPage.offDone', { metres: isolate(m(off)) })}</span>
        </Note>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card>
          <div className="flex items-center gap-3">
            <RollEnd studio={r.studio} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-muted">{t('rollPage.left')}</span>
              <b className="block text-[26px] leading-tight [font-variant-numeric:tabular-nums]">{m(r.leftCm)}</b>
            </span>
          </div>
          <Tape value={r.leftCm / r.lengthCm} min={r.leftCm ? 2 : 0} tone={r.makes === 0 ? 'late' : undefined} label={t('cloth.tapeRoll')} />
          {r.leftCm ? null : <p className="m-0 font-semibold text-muted">{t('rollPage.empty')}</p>}
          <DefinitionList
            items={[
              { key: 'lot', term: t('rollPage.lot'), value: r.lot ? <bdi dir="ltr">{r.lot}</bdi> : t('noLot') },
              { key: 'length', term: t('rollPage.length'), value: m(r.lengthCm) },
              { key: 'in', term: t('rollPage.in'), value: formatDay(r.inOn, locale, true) },
              ...(r.came
                ? [{
                    key: 'came', term: t('coming.cameWith'),
                    value: (
                      <>
                        {opensModule(viewer.role, 'buy') ? (
                          <Link href={`/purchasing/orders/${r.came.number}`} prefetch={false} className={PURCHASE_LINK}>
                            <bdi dir="ltr">{purchaseNumber(r.came.number)}</bdi>
                          </Link>
                        ) : (
                          <bdi dir="ltr">{purchaseNumber(r.came.number)}</bdi>
                        )}{' '}
                        · <bdi>{localName(locale, r.came.supplierAr, r.came.supplierEn)}</bdi>
                      </>
                    ),
                  }]
                : []),
              ...(r.makes === null ? [] : [{ key: 'makes', term: t('rollPage.makes'), value: r.makes ? t('thobes', { count: r.makes }) : t('cloth.tooShort') }]),
              ...(costs ? [{ key: 'price', term: t('rollPage.price'), value: r.price === null ? '—' : formatMoney(r.price, locale) }] : []),
              ...(costs && r.worth !== null ? [{ key: 'worth', term: t('rollPage.worth'), value: formatMoney(r.worth, locale) }] : []),
            ]}
          />
        </Card>
        {keeps ? (
          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t('rollPage.details')}>
              <ActionForm action={changeRollAction.bind(null, r.number)} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start gap-3">
                  <TextField name="lot" label={t('fields.lot')} optional defaultValue={r.lot} dir="ltr" maxLength={LOT_MAX} autoComplete="off" className="min-w-[150px] flex-1" />
                  {costs ? <TextField name="price" label={t('fields.price')} optional hint={t('fields.priceHint')} defaultValue={r.price === null ? '' : String(r.price / 100)} inputMode="decimal" dir="ltr" maxLength={12} autoComplete="off" className="min-w-[150px] flex-1" /> : null}
                </div>
                <FormMessage />
                <SubmitButton variant="secondary" className="self-start">
                  {t('rollPage.save')}
                </SubmitButton>
              </ActionForm>
            </Card>
            {r.leftCm ? (
              <Card id="off" title={t('rollPage.offTitle')}>
                <p className="m-0 text-muted">{t('rollPage.offLead')}</p>
                {r.came && costs ? (
                  <Note tone="info">
                    <Link href={`/purchasing/orders/${r.came.number}`} prefetch={false} className="text-inherit underline underline-offset-[3px]">
                      {t('coming.giveBack', { order: isolate(purchaseNumber(r.came.number)) })}
                    </Link>
                  </Note>
                ) : null}
                <ActionForm action={writeOffAction.bind(null, r.number)} className="flex flex-col gap-3">
                  <input type="hidden" name="shown" value={r.leftCm} />
                  <SelectField name="reason" label={t('rollPage.reason')} options={[{ value: '', label: t('fields.choose') }, ...OFF_REASONS.map((x) => ({ value: x, label: t('rollPage.reasons', { reason: x }) }))]} />
                  <RadioCards name="how" legend={t('rollPage.how')} defaultValue="all" options={[{ value: 'all', label: t('rollPage.all', { metres: isolate(m(r.leftCm)) }) }, { value: 'part', label: t('rollPage.part') }]} />
                  <TextField name="metres" label={t('rollPage.partMetres')} inputMode="decimal" dir="ltr" maxLength={8} autoComplete="off" className="max-w-[240px]" />
                  <FormMessage />
                  <SubmitButton variant="danger" className="self-start">
                    {t('rollPage.off')}
                  </SubmitButton>
                </ActionForm>
              </Card>
            ) : (
              // A count of this roll alone.
              <Card title={t('rollPage.foundTitle')}>
                <p className="m-0 text-muted">{t('rollPage.foundLead')}</p>
                <ActionForm action={foundAction.bind(null, r.clothId, r.number)} className="flex flex-col gap-3">
                  <input type="hidden" name={`shown:${r.number}`} value={0} />
                  <TextField name={`metres:${r.number}`} label={t('count.fieldLabel', { number: r.number })} inputMode="decimal" dir="ltr" maxLength={8} autoComplete="off" className="max-w-[240px]" />
                  <FormMessage />
                  <SubmitButton variant="secondary" className="self-start">
                    {t('rollPage.found')}
                  </SubmitButton>
                </ActionForm>
              </Card>
            )}
          </div>
        ) : null}
      </div>
      <h2 className="m-0 text-[15px] font-bold">{t('rollPage.moves')}</h2>
      <Rows
        label={t('rollPage.moves')}
        columns={[
          { key: 'when', head: t('columns.when') },
          { key: 'metres', head: t('columns.metres'), n: true },
          { key: 'reference', head: t('columns.reference') },
          { key: 'by', head: t('columns.by') },
          { key: 'movement', head: t('columns.movement') },
        ]}
        rows={r.moves.map((x) => {
          const when = formatDateTime(x.at, locale);
          const amount = <MoveAmount key="metres" amount={x.cm} text={m(x.cm)} />;
          const reference = <MoveReference key="reference" move={x} t={t} />;
          const by = x.staffAr ? <bdi key="by">{localName(locale, x.staffAr, x.staffEn)}</bdi> : null;
          const chip = <MoveChip kind={x.kind} amount={x.cm} t={t} />;
          return {
            key: x.id, name: when, chip, cells: [amount, reference, by ?? '—'],
            brief: <MoveBrief name={when} amount={amount} chip={chip} facts={[x.orderNumber === null && !x.reason ? null : reference, by]} />,
          };
        })}
      />
    </>
  );
}
