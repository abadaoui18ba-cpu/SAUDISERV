import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { fromMm, MEASURES, type Unit } from '@/domain/measurements';
import { formatDate } from '@/i18n/format';
import { localName } from '@/i18n/text';
import type { DesignPerson } from '@/server/designs';

const PASSPORT: Record<DesignPerson['freshness']['state'], { tone: ChipTone; label: 'valid' | 'stale' | 'notMeasured' }> = {
  valid: { tone: 'good', label: 'valid' },
  stale: { tone: 'late', label: 'stale' },
  estimated: { tone: 'bad', label: 'notMeasured' },
  none: { tone: 'bad', label: 'notMeasured' },
};

/**
 * The measurement passport under the studio's figure (studio.js): whether this person's
 * measurements can be used for an order, and the values. Measuring and the quick check stay
 * on the customer's page.
 */
export async function StudioPassport({ person, unit }: { person: DesignPerson; unit: Unit }) {
  const [t, locale] = await Promise.all([getTranslations('customers'), getLocale()]);
  const state = person.freshness.state;
  const look = PASSPORT[state];
  const m = person.measurements;
  const customerPage = `/customers/${person.customerId}?p=${person.profileId}`;
  return (
    <section aria-labelledby="studio-passport" className={`flex flex-col gap-2 rounded-card border bg-surface-2 p-3 ${state === 'stale' ? 'border-tape' : 'border-line'}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id="studio-passport" className="m-0 text-sm font-bold">
          {t('passport.title')} · <bdi>{person.profileName}</bdi>
        </h3>
        <Chip tone={look.tone}>{t(`passport.${look.label}`)}</Chip>
      </div>
      {state === 'none' || state === 'estimated' || !m ? (
        <>
          <Note>{t(state === 'estimated' ? 'passport.estimated' : 'passport.none')}</Note>
          <Link href={`${customerPage}#measure`} prefetch={false} className="self-start font-semibold text-ink underline underline-offset-4">
            {t('passport.takeNow')}
          </Link>
        </>
      ) : (
        <>
          <MeasureStrip values={m.values} unit={unit} />
          <p className="m-0 text-[12.5px] text-muted">
            {t('passport.version', {
              date: formatDate(m.takenAt, locale),
              name: localName(locale, m.takenByAr, m.takenByEn),
              source: t(`sources.${m.source}`),
            })}{' '}
            {person.child ? t('passport.child') : t('passport.adult')}
          </p>
          {state === 'stale' ? (
            <Link href={`${customerPage}#passport`} prefetch={false} className="self-start font-semibold text-ink underline underline-offset-4">
              {t('quick.title')}
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The nine measures in a row of small boxes (the prototype's `.mstrip`). */
export async function MeasureStrip({ values, unit }: { values: Record<(typeof MEASURES)[number], number>; unit: Unit }) {
  const t = await getTranslations('customers');
  return (
    <dl className="m-0 flex flex-wrap gap-1.5">
      {MEASURES.map((k) => (
        <div key={k} className="min-w-[62px] rounded-md border border-line bg-surface px-2 py-1">
          <dt className="text-[11.5px] text-muted">{t(`measures.${k}`)}</dt>
          <dd className="m-0 font-bold [font-variant-numeric:tabular-nums]">{fromMm(values[k], unit)}</dd>
        </div>
      ))}
    </dl>
  );
}
