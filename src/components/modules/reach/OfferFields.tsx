import { getTranslations } from 'next-intl/server';
import { RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import type { Day } from '@/domain/calendar';
import { EVERY_LIMITS, NEEDS, OFFER_KINDS, OFFER_NAME_MAX, type OfferKind } from '@/domain/modules/reach/card';
import type { OfferRow } from '@/server/modules/reach/offers';

/** What a field is for: only the kinds that need it show it. */
const SHOWN = {
  every: 'hidden group-has-[[name=kind][value=every]:checked]/kind:block group-has-[[name=kind][value=card]:checked]/kind:block',
  /** The two mean another thobe by the same number */
  onOrder: 'group-has-[[name=kind][value=card]:checked]/kind:hidden',
  onCard: 'hidden group-has-[[name=kind][value=card]:checked]/kind:inline',
};

/** What the shop usually gives with each, to begin with. */
export const STARTS: Record<OfferKind, { percent: number; every: number }> = {
  every: { percent: 100, every: 5 },
  family: { percent: 15, every: 5 },
  until: { percent: 10, every: 5 },
  back: { percent: 20, every: 5 },
  card: { percent: 100, every: 10 },
};

/** An offer's form (decision 476): a new one says its kind; one that is there keeps it. */
export async function OfferFields({ offer, kind, today, hasCard }: { offer: OfferRow | null; kind: OfferKind; today: Day; hasCard: boolean }) {
  const t = await getTranslations('reach');
  const everyHint = offer ? t(kind === 'card' ? 'offer.cardHint' : 'offer.everyHint') : <><span className={SHOWN.onOrder}>{t('offer.everyHint')}</span><span className={SHOWN.onCard}>{t('offer.cardHint')}</span></>;
  const start = offer ?? { ...STARTS[kind], nameAr: '', nameEn: null, until: null }, fixed = offer !== null, needs = NEEDS[kind];
  return (
    <>
      {fixed ? (
        <p className="m-0"><b>{t(`offers.kinds.${kind}.name`)}</b> <span className="text-muted">{t(`offers.kinds.${kind}.what`)}</span></p>
      ) : (
        <RadioCards name="kind" legend={t('offer.kind')} defaultValue={kind} options={OFFER_KINDS.filter((k) => k !== 'card' || !hasCard).map((k) => ({ value: k, label: t(`offers.kinds.${k}.name`), hint: t(`offers.kinds.${k}.what`) }))} />
      )}
      <div className="grid items-start gap-3 wide:grid-cols-2">
        <TextField name="nameAr" label={t('offer.nameAr')} hint={t('offer.nameHint')} defaultValue={start.nameAr} maxLength={OFFER_NAME_MAX} lang="ar" dir="rtl" autoComplete="off" />
        <TextField name="nameEn" label={t('offer.nameEn')} optional defaultValue={start.nameEn} maxLength={OFFER_NAME_MAX} lang="en" dir="ltr" autoComplete="off" />
        <TextField name="percent" label={t('offer.percent')} hint={t('offer.percentHint')} defaultValue={String(start.percent)} inputMode="numeric" autoComplete="off" />
        <div className={fixed ? (needs.every ? '' : 'hidden') : SHOWN.every}>
          <SelectField name="every" label={t('offer.every')} hint={everyHint} defaultValue={String(start.every ?? STARTS[kind].every)} options={Array.from({ length: EVERY_LIMITS.max - EVERY_LIMITS.min + 1 }, (_, i) => String(i + EVERY_LIMITS.min)).map((n) => ({ value: n, label: n }))} />
        </div>
        <TextField name="until" type="date" label={t('offer.until')} hint={t('offer.untilHint')} defaultValue={start.until} min={fixed && start.until && start.until < today ? start.until : today} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{t(fixed ? 'offer.save' : 'offer.add')}</SubmitButton>
        <ButtonLink href="/marketing?tab=offers">{t('offer.cancel')}</ButtonLink>
      </div>
    </>
  );
}
