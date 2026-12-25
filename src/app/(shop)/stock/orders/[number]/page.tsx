import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { RollRows, type RollChoice } from '@/components/modules/stock/RollRows';
import { SourceFields } from '@/components/modules/stock/SourceFields';
import type { StockT } from '@/components/modules/stock/text';
import { ButtonForm } from '@/components/orders/OrderChanges';
import { CLOTH_TONE } from '@/components/orders/PieceClothLine';
import { relDay } from '@/components/orders/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { choosesCloth, keepsStock } from '@/domain/modules/stock/access';
import { metresInput } from '@/domain/modules/stock/amounts';
import type { FromRoll } from '@/domain/modules/stock/said';
import { orderNumber } from '@/domain/order';
import { canOpen } from '@/domain/roles';
import { formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { orderClothPage, type OrderClothPage, type OrderPiece, type RollOn } from '@/server/modules/stock/order-cloth';
import { requireModule } from '@/server/viewer';
import { cutAction, giveBackAction, letCutGoAction, setClothAction, undoCutAction } from '../../actions';

const DONE = ['set', 'record', 'correct', 'more', 'undo', 'letGo', 'give'] as const;

/** An order's number as this page's address has it: 1002. */
const numberIn = (segment: string): number | null => (/^\d{1,9}$/.test(segment) ? Number(segment) : null);

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }): Promise<Metadata> {
  const number = numberIn((await params).number);
  return { title: number === null ? undefined : (await getTranslations('stock'))('orderPage.title', { order: orderNumber(number) }) };
}

/** An order's cloth: what each piece is made from, what was cut for it, and putting either right. */
export default async function OrderClothRoute({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ done?: string | string[] }> }) {
  const viewer = await requireModule('stock');
  if (!choosesCloth(viewer.role)) notFound();
  const number = numberIn((await params).number);
  const [page, search, locale, t, to] = await Promise.all([number === null ? null : orderClothPage(viewer, number), searchParams, getLocale(), getTranslations('stock'), getTranslations('orders')]);
  const first = page?.pieces[0];
  if (!page || !first) notFound();
  const done = DONE.find((d) => d === search.done);
  const today = riyadhDay(new Date());
  return (
    <>
      <BackLink href="/stock?tab=cut" label={t('orderPage.back')} />
      <PageHeader
        title={t('orderPage.title', { order: isolate(orderNumber(first.number)) })}
        subtitle={[isolate(first.who), t('cut.due', { day: relDay(to, first.promisedOn, today, locale) })].join(' · ')}
        actions={canOpen(viewer.role, 'orders') ? <ButtonLink href={`/orders/${first.number}`}>{t('orderPage.open')}</ButtonLink> : null}
      />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{t(`orderPage.${done}Done`)}</span>
        </Note>
      ) : null}
      {first.cancelled ? <Note tone="late">{t('orderPage.cancelled')}</Note> : null}
      {page.pieces.map((p) => (
        <section key={p.itemId} className="grid items-start gap-4 wide:grid-cols-2">
          <Card
            title={to('item', { quantity: p.quantity, name: localName(locale, p.nameAr, p.nameEn) })}
            actions={p.facts ? <Chip tone={CLOTH_TONE[p.facts.state]}>{to(`page.cloth.states.${p.facts.state}`)}</Chip> : null}
          >
            <Facts piece={p} locale={locale} t={t} />
          </Card>
          <Forms piece={p} page={page} keeps={keepsStock(viewer.role)} locale={locale} t={t} />
        </section>
      ))}
    </>
  );
}

function Facts({ piece: p, locale, t }: { piece: OrderPiece; locale: string; t: StockT }) {
  const m = (cm: number) => formatMetres(cm, locale);
  const f = p.facts;
  if (!f) return <p className="m-0 text-muted">{t(p.settled ? 'orderPage.firstUnsaid' : 'orderPage.untold')}</p>;
  const own = f.own;
  return (
    <>
      <DefinitionList
        items={[
          ...(f.cloth ? [{ key: 'cloth', term: t('columns.cloth'), value: <bdi>{localName(locale, f.cloth.nameAr, f.cloth.nameEn)}</bdi> }] : []),
          ...(own ? [{ key: 'own', term: t('orderPage.own'), value: <><bdi>{own.what}</bdi> · {m(own.cm)}</> }] : []),
          ...(p.pieceCm !== null && f.state !== 'none' ? [{ key: 'takes', term: t('orderPage.takes'), value: t('orderPage.takesValue', { total: isolate(m(p.pieceCm * p.quantity)), pieces: p.quantity, piece: isolate(m(p.pieceCm)) }) }] : []),
          ...(f.rolls.length
            ? [
                {
                  key: 'rolls',
                  term: t(f.state === 'cut' || f.state === 'unsaid' ? 'orderPage.cutFrom' : 'orderPage.planned'),
                  value: f.rolls.map((r) => (
                    <span key={r.number} className="block">
                      {t('orderPage.fromRoll', { metres: isolate(m(r.cm)), number: r.number })}
                      {r.lot ? <small className="block text-[12.5px] font-normal text-muted">{t('lot', { lot: isolate(r.lot) })}</small> : null}
                    </span>
                  )),
                },
              ]
            : []),
          ...(own && own.backCm !== null ? [{ key: 'back', term: t('orderPage.backTerm'), value: own.backCm ? m(own.backCm) : t('orderPage.nothingBack') }] : []),
        ]}
      />
      {f.state === 'cut' && !p.known ? <p className="m-0 text-muted">{t('orderPage.firstUnsaid')}</p> : null}
      {f.missing ? <Note tone="bad">{t('cut.shortBody', { fits: p.quantity - f.missing, pieces: p.quantity })}</Note> : f.lots > 1 && f.state === 'held' ? <Note tone="late">{t('cut.lotsBody')}</Note> : null}
    </>
  );
}

/** What can still be said of a piece: its cloth until it is cut, then the cut itself, and what goes back to the customer. */
function Forms({ piece: p, page, keeps, locale, t }: { piece: OrderPiece; page: OrderClothPage; keeps: boolean; locale: string; t: StockT }) {
  const state = p.facts?.state ?? null;
  const own = p.facts?.own ?? null;
  const cut = state === 'cut' ? (p.facts?.rolls ?? []) : [];
  const cloths = page.cloths.map((c) => ({ id: c.id, name: localName(locale, c.nameAr, c.nameEn), freeCm: c.freeCm }));
  // The rolls of its own cloth first: another one only when that isn't what was cut.
  const choices = (rolls: readonly RollOn[]): RollChoice[] => {
    const several = new Set(rolls.map((r) => r.clothId)).size > 1;
    return rolls
      .toSorted((a, b) => Number(b.clothId === p.clothId) - Number(a.clothId === p.clothId))
      .map((r) => ({ number: r.number, lot: r.lot, cm: r.cm, cloth: several ? localName(locale, r.nameAr, r.nameEn) : null }));
  };
  const mine = p.clothId ? page.rolls.filter((r) => r.clothId === p.clothId) : page.rolls;
  // Cut already, though nobody recorded it: also from a roll that is finished since.
  const late = state === 'unsaid' || p.settled;
  const toRecord = choices(late ? [...page.rolls, ...p.finished] : page.rolls);
  /** The rolls once a wrong cut has given back what it took, with those it had used up. */
  const usedUp = cut.filter((c) => !page.rolls.some((r) => r.number === c.number)).map((c): RollOn => ({ number: c.number, lot: c.lot, cm: 0, clothId: p.clothId ?? '', nameAr: p.facts?.cloth?.nameAr ?? '', nameEn: p.facts?.cloth?.nameEn ?? null }));
  const toCorrect = choices([...usedUp, ...page.rolls, ...p.finished.filter((r) => !usedUp.some((u) => u.number === r.number))]).map((r) => ({ ...r, cm: r.cm + (p.gives.find((g) => g.number === r.number)?.cm ?? 0) }));
  const planned: FromRoll[] = late || p.facts?.missing ? [] : (p.facts?.rolls ?? []);
  const forms = [
    p.open ? (
      <Form key="set" title={t('orderPage.setTitle')} action={setClothAction.bind(null, p.itemId, p.number)} submit={t('orderPage.set')} primary={state === 'ask' || state === null}>
        <SourceFields
          cloths={cloths}
          value={{ from: state === 'own' || state === 'none' ? state : (p.clothId ?? ''), ownWhat: own?.what ?? '', ownMetres: own ? metresInput(own.cm) : '', pieceMetres: p.ownPieceCm === null ? '' : metresInput(p.ownPieceCm) }}
          usualCm={p.usualCm}
        />
      </Form>
    ) : null,
    keeps && ((p.open && state !== 'own') || late) && toRecord.length ? (
      <Form key="record" title={t('orderPage.recordTitle')} lead={t(late ? 'orderPage.unsaidLead' : 'orderPage.recordLead')} action={cutAction.bind(null, p.itemId, p.number, 'record')} submit={t('orderPage.record')} primary={state === 'unsaid'}>
        <RollRows rolls={toRecord} initial={planned} />
      </Form>
    ) : null,
    keeps && state === 'unsaid' ? (
      <Card key="letGo" title={t('orderPage.letGoTitle')}>
        <p className="m-0 text-muted">{t('orderPage.letGoLead')}</p>
        <ButtonForm action={letCutGoAction.bind(null, p.itemId, p.number)} label={t('orderPage.letGo')} />
      </Card>
    ) : null,
    keeps && cut.length ? (
      <Form key="correct" title={t('orderPage.correctTitle')} lead={t('orderPage.correctLead')} action={cutAction.bind(null, p.itemId, p.number, 'correct')} submit={t('orderPage.correct')}>
        <RollRows rolls={toCorrect} initial={cut} />
      </Form>
    ) : null,
    keeps && state === 'cut' && mine.length && !p.cancelled ? (
      <Form key="more" title={t('orderPage.moreTitle')} lead={t('orderPage.moreLead')} action={cutAction.bind(null, p.itemId, p.number, 'more')} submit={t('orderPage.more')}>
        <RollRows rolls={choices(mine)} initial={[]} />
      </Form>
    ) : null,
    keeps && p.early ? (
      <Card key="undo" title={t('orderPage.undoTitle')}>
        <p className="m-0 text-muted">{t('orderPage.undoLead')}</p>
        <ButtonForm action={undoCutAction.bind(null, p.itemId, p.number)} label={t('orderPage.undo')} variant="danger" />
      </Card>
    ) : null,
    own && !p.open ? (
      <Form key="give" title={t('orderPage.giveTitle')} lead={t('orderPage.giveLead', { metres: isolate(formatMetres(own.cm, locale)) })} action={giveBackAction.bind(null, p.itemId, p.number)} submit={t('orderPage.give')} primary={own.backCm === null}>
        <TextField name="backMetres" label={t('orderPage.giveMetres')} defaultValue={own.backCm === null ? '' : metresInput(own.backCm)} inputMode="decimal" dir="ltr" maxLength={8} autoComplete="off" className="max-w-[200px]" />
      </Form>
    ) : null,
  ].filter(Boolean);
  return forms.length ? <div className="flex min-w-0 flex-col gap-4">{forms}</div> : null;
}

function Form({ title, lead, action, submit, primary = false, children }: { title: string; lead?: string; action: FormAction; submit: string; primary?: boolean; children: ReactNode }) {
  return (
    <Card title={title}>
      {lead ? <p className="m-0 text-muted">{lead}</p> : null}
      <ActionForm action={action} className="flex flex-col gap-3">
        {children}
        <FormMessage />
        <SubmitButton variant={primary ? 'primary' : 'secondary'} className="self-start">
          {submit}
        </SubmitButton>
      </ActionForm>
    </Card>
  );
}
