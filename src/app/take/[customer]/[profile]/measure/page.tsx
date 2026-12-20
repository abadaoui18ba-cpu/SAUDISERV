import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { MeasureStep } from '@/components/take/MeasureStep';
import { TakeFrame } from '@/components/take/TakeFrame';
import { formatDate } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { getCustomer } from '@/server/customers';
import { measurementUnit } from '@/server/preferences';
import { requireTaker } from '@/server/viewer';
import { measureAction } from '../../../actions';

/**
 * Step 2 of an order on the phone: the person's measurements, checked or taken on them. Sent
 * here from a design (step 4 waits for measurements), it goes back to that design.
 */
export default async function TakeMeasurePage({
  params,
  searchParams,
}: {
  params: Promise<{ customer: string; profile: string }>;
  searchParams: Promise<{ design?: string | string[] }>;
}) {
  const viewer = await requireTaker();
  const [{ customer: customerId, profile: profileId }, search] = await Promise.all([params, searchParams]);
  const design = typeof search.design === 'string' ? search.design : null;
  const [customer, unit, t, locale] = await Promise.all([getCustomer(viewer, customerId), measurementUnit(), getTranslations('phoneOrder.measure'), getLocale()]);
  const profile = customer?.profiles.find((p) => p.id === profileId);
  if (!customer || !profile) notFound();

  const latest = profile.sets[0] ?? null;
  const state = profile.freshness.state;
  const name = isolate(profile.name);
  const hint = latest && state !== 'none' ? t(state, { name, date: formatDate(latest.takenAt, locale) }) : t('none', { name });

  return (
    <TakeFrame step="measure" back={`/take?customer=${customer.id}&profile=${profile.id}`}>
      <MeasureStep
        action={measureAction.bind(null, customer.id, profile.id, design)}
        unit={unit}
        latest={latest ? { id: latest.id, values: latest.values } : null}
        valid={state === 'valid'}
        hint={hint}
        personName={profile.name}
      />
    </TakeFrame>
  );
}
