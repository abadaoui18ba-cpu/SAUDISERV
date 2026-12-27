import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createOrderAction } from '@/app/(shop)/orders/actions';
import { NewOrderForm } from '@/components/orders/NewOrderForm';
import { designName } from '@/components/studio/text';
import { TakeFrame } from '@/components/take/TakeFrame';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { ButtonLink } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { designNumber } from '@/domain/design';
import { needsNote, QUANTITY_MAX } from '@/domain/order';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { newOrderContext } from '@/server/orders';
import { requireTaker } from '@/server/viewer';

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');

/**
 * Step 4 of an order on the phone: the approved design ordered, with the deposit, the promised
 * date from the workload and a fitting. Out-of-date measurements stop it here (brief rule 3).
 */
export default async function TakeOrderPage({ params, searchParams }: { params: Promise<{ customer: string; profile: string }>; searchParams: Promise<{ design?: Param }> }) {
  const viewer = await requireTaker();
  const [{ customer: customerId, profile: profileId }, search] = await Promise.all([params, searchParams]);
  const base = `/take/${customerId}/${profileId}`;
  const context = await newOrderContext(viewer, customerId, profileId);
  if (!context || context.person.profileId !== profileId) notFound();
  const design = context.designs.find((d) => d.id === one(search.design));
  // Only an approved design is ordered: anything else goes back to the design.
  if (!design) redirect(`${base}/design`);

  const [t, to, ts, tcat, tc, locale] = await Promise.all([
    getTranslations('phoneOrder'),
    getTranslations('orders'),
    getTranslations('studio'),
    getTranslations('catalog'),
    getTranslations('customers'),
    getLocale(),
  ]);
  const { person } = context;
  const state = person.freshness.state;
  const back = `${base}/design?design=${design.id}`;

  return (
    <TakeFrame step="order" back={back}>
      <section aria-labelledby="take-design" className="flex items-center gap-3 rounded-card border border-line bg-surface p-2.5 pe-3.5">
        <span className="w-[56px] flex-none overflow-hidden rounded-md bg-stage">
          <ThobeFigure look={lookOf(design.spec, 'front')} measurements={null} thumb />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <small className="text-xs text-muted">{to('take.form.design')}</small>
          <b id="take-design" className="truncate text-[14px]">
            {designName(tcat, design.spec)}
          </b>
          <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">
            {ts('numberVersion', { number: isolate(designNumber(design.number)), version: design.version })} · {formatMoney(design.price, locale)}
          </small>
        </span>
        <Link href={back} className="font-semibold text-ink underline underline-offset-4">
          {t('order.change')}
        </Link>
      </section>

      {state !== 'valid' ? (
        <Note>
          <div className="flex flex-col items-start gap-2">
            <b>{state === 'stale' ? t('order.stale') : tc(state === 'estimated' ? 'passport.estimated' : 'passport.none')}</b>
            <ButtonLink href={`${base}/measure?design=${design.id}`} size="sm" variant="primary">
              {tc('passport.takeNow')}
            </ButtonLink>
          </div>
        </Note>
      ) : !context.branches.length ? (
        <Note>{to('take.form.noShowroom')}</Note>
      ) : (
        <NewOrderForm
          phone
          action={createOrderAction.bind(null, {
            customerId: person.customerId,
            profileId: person.profileId,
            source: { kind: 'design', designId: design.id, version: design.version },
            flow: 'take',
          })}
          today={context.today}
          settings={context.settings}
          workload={context.workload}
          vat={context.vat}
          piece={{
            note: 'note',
            noteRequired: needsNote('design', design.garment),
            garmentName: tcat(`garments.${design.garment}`),
            base: design.price,
            free: false,
            workDays: design.workDays,
            maxQuantity: QUANTITY_MAX,
          }}
          cloth={context.cloths.get(design.id) ?? null}
          offers={context.offers}
          eid={context.eid ? { ...context.eid, owner: viewer.role === 'owner' } : null}
          addOns={[]}
          forWhom={person.profileName === person.customerName ? [person.customerName] : [person.profileName, person.customerName]}
          branches={context.branches.map((b) => ({ id: b.id, name: localName(locale, b.nameAr, b.nameEn) }))}
          branchId={context.branchId}
        />
      )}
    </TakeFrame>
  );
}
