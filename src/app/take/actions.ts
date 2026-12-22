'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { fromMm, MEASURE_LIMITS_CM, MEASURES, UNITS, type Measure } from '@/domain/measurements';
import { formatSaudiMobile } from '@/domain/phone';
import { canTakeOnPhone } from '@/domain/roles';
import { listBranches } from '@/server/branches';
import { findByMobile, saveCustomer, saveMeasurements } from '@/server/customers';
import { openDesignId } from '@/server/designs';
import { FormReader } from '@/server/form';
import { isUuid } from '@/server/ids';
import { requireViewer, type Viewer } from '@/server/viewer';

/**
 * The phone's steps to an order. Each step's service checks the permission and the rules again;
 * these turn a refusal into a message, and a step done into the next step.
 */
async function taker(): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (canTakeOnPhone(viewer.role)) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;

export type NumberLookup = { kind: 'found'; id: string } | { kind: 'new'; mobile: string } | { kind: 'invalid' } | { kind: 'refused' };

/** Step 1: the customer who has the number typed, or a new customer with it (brief rule 1). */
export async function lookUpNumberAction(typed: string): Promise<NumberLookup> {
  const viewer = await taker();
  if (!isViewer(viewer)) return { kind: 'refused' };
  const found = await findByMobile(viewer, typed);
  return found.kind === 'new' ? { kind: 'new', mobile: formatSaudiMobile(found.mobile) } : found;
}

/**
 * Step 1, a new customer: the name, and the number typed (if any). They belong to the showroom
 * the order is taken in, get the shop's messages on WhatsApp in the language chosen, or, without a
 * number, collect with the printed receipt; offers wait for their consent on the customer page.
 */
export async function addCustomerAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await taker();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations();
  const name = form.text('name');
  if (!name) form.fail('name', t('phoneOrder.customer.nameRequired'));
  const mobile = form.mobile('mobile');
  // Asked only with a number: without one, no message goes.
  const language = form.raw('language') === 'en' ? 'en' : 'ar';
  if (!form.ok || !name) return form.refused();

  const branches = (await listBranches(viewer)).filter((b) => b.active && b.kind === 'showroom');
  const branch = branches.find((b) => b.id === viewer.branchId) ?? branches[0];
  if (!branch) return form.refused(t('orders.take.form.noShowroom'));

  const result = await saveCustomer(viewer, null, {
    name,
    mobile,
    homeBranchId: branch.id,
    vip: false,
    channel: mobile ? 'whatsapp' : 'receipt',
    language,
    marketingConsent: false,
    notes: null,
    isCompany: false,
    vatNumber: null,
    poNumber: null,
    address: null,
  }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return form.savedBefore(`/take?customer=${result.saved.id}`);
    // Someone added the number meanwhile: this is their customer.
    if (result.reason === 'mobileTaken') redirect(`/take?customer=${result.holderId}`);
    return form.refused(result.reason === 'branchInvalid' ? t('customers.form.branchInvalid') : t('customers.form.notFound'));
  }
  revalidatePath('/customers', 'layout');
  if (!result.profileId) return form.refused(t('customers.form.notFound'));
  redirect(`/take/${result.id}/${result.profileId}/measure`);
}

/**
 * Step 2: the nine measures, taken on the customer. Values still the same as valid saved ones are
 * only confirmed; anything else is saved as a new version (brief rule 2).
 */
export async function measureAction(customerId: string, profileId: string, designId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await taker();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('customers');
  const unit = form.choice('unit', UNITS);
  if (!unit) return form.refused();

  const typed = Object.fromEntries(MEASURES.map((m) => [m, form.raw(m)])) as Record<Measure, string>;
  const result = await saveMeasurements(viewer, customerId, profileId, { typed, unit, source: 'body', basedOn: form.raw('basedOn') || null, confirmsValid: true }, form.send());
  // Step 3 continues the design the staff came from, else the person's open one: named here, the
  // step needs no second trip to find it (it checks the design is the person's).
  const next = async (measured: boolean) => {
    const design = designId && isUuid(designId) ? designId : await openDesignId(viewer, customerId, profileId);
    const query = [design ? `design=${design}` : '', measured ? 'measured=1' : ''].filter(Boolean).join('&');
    return `/take/${customerId}/${profileId}/design${query ? `?${query}` : ''}`;
  };
  if (!result.ok) {
    if (result.reason === 'unchanged') redirect(await next(false));
    if (result.reason === 'savedBefore') {
      revalidatePath('/customers', 'layout');
      return form.savedBefore();
    }
    if (result.reason === 'invalid') {
      const mm = { min: MEASURE_LIMITS_CM.min * 10, max: MEASURE_LIMITS_CM.max * 10 };
      const range = t('measurements.range', { min: fromMm(mm.min, unit), max: fromMm(mm.max, unit), unit: t(`units.${unit}`) });
      for (const [m, reason] of Object.entries(result.errors)) form.fail(m, reason === 'range' ? range : t('measurements.format'));
      return form.refused();
    }
    return form.refused(t('form.notFound'));
  }
  revalidatePath('/customers', 'layout');
  redirect(await next(true));
}
