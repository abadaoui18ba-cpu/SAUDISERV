'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { ADDRESS_MAX, birthYearRange, CHANNELS, NOTES_MAX, PO_MAX, RELATIONS } from '@/domain/customer';
import { LOCALES } from '@/i18n/config';
import { FORM_SOURCES, fromMm, MEASURE_LIMITS_CM, MEASURES, QUICK_CHECK, UNITS, type Measure, type Unit } from '@/domain/measurements';
import { can, canManageShop, canOpen } from '@/domain/roles';
import { normalizeVatNumber } from '@/domain/shop';
import { formatMoney, riyadhYear } from '@/i18n/format';
import { deleteCustomer, PROFILES_MAX, removeProfile, saveCustomer, saveMeasurements, saveProfile, saveQuickCheck } from '@/server/customers';
import { FormReader } from '@/server/form';
import { setUnitCookie } from '@/server/preferences';
import { requireViewer, type Viewer } from '@/server/viewer';

/**
 * The customer screens' actions. The services check every permission again; this only turns a
 * refusal into a message instead of an error page.
 */
async function allowed(check: (viewer: Viewer) => boolean): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (check(viewer)) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;
const opensCustomers = (v: Viewer) => canOpen(v.role, 'customers');
const measures = (v: Viewer) => canOpen(v.role, 'customers') && can(v.role, 'measure');

/** Creates a customer (id null) or changes one. */
export async function saveCustomerAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await allowed(opensCustomers);
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations();
  const name = form.text('name', { required: true });
  const mobile = form.mobile('mobile');
  const channel = form.choice('channel', CHANNELS);
  const language = form.choice('language', LOCALES);
  const notes = form.text('notes', { max: NOTES_MAX, multiline: true });
  const isCompany = form.checkbox('isCompany');
  const vatInput = isCompany ? form.raw('vatNumber').trim() : '';
  const vatNumber = vatInput ? normalizeVatNumber(vatInput) : null;
  if (vatInput && !vatNumber) form.fail('vatNumber', t('forms.vatInvalid'));
  const poNumber = isCompany ? form.text('poNumber', { max: PO_MAX }) : null;
  const address = isCompany ? form.text('address', { max: ADDRESS_MAX, multiline: true }) : null;
  if (!form.ok || !name || !channel || !language) return form.refused();

  const result = await saveCustomer(viewer, id, {
    name,
    mobile,
    homeBranchId: form.raw('homeBranchId'),
    vip: form.checkbox('vip'),
    channel,
    language,
    marketingConsent: form.checkbox('marketingConsent'),
    notes,
    isCompany,
    vatNumber,
    poNumber,
    address,
  }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return form.savedBefore(`/customers/${result.saved.id}`);
    if (result.reason === 'mobileTaken') {
      form.fail('mobile', t('customers.form.mobileTaken'));
      return { ...form.refused(t('customers.form.mobileTaken')), link: { href: `/customers/${result.holderId}`, label: t('customers.form.openHolder') } };
    }
    if (result.reason === 'branchInvalid') form.fail('homeBranchId', t('customers.form.branchInvalid'));
    return form.refused(result.reason === 'notFound' ? t('customers.form.notFound') : undefined);
  }
  revalidatePath('/customers', 'layout');
  if (id === null) redirect(`/customers/${result.id}?created=${isCompany ? 'company' : 'person'}`);
  if (!result.moved) return { status: 'success', message: t('forms.saved') };
  // What went to the number before is closed, and what waits for the new one is said (decision 368).
  const { orders, byHand, designs } = result.moved;
  const said = [t('forms.saved'), t('customers.form.moved.closed')];
  if (orders) said.push(t(`customers.form.moved.${byHand ? 'waiting' : 'going'}`, { n: orders }));
  if (designs) said.push(t('customers.form.moved.designs', { n: designs }));
  return { status: 'success', message: said.join(' '), ...(orders && byHand ? { link: { href: '/dashboard/messages', label: t('customers.form.moved.open') } } : {}) };
}

/** Centimetres or inches on this device. Works without JavaScript. */
export async function setUnitAction(formData: FormData): Promise<void> {
  const unit = formData.get('unit');
  if (unit !== 'cm' && unit !== 'in') return;
  await setUnitCookie(unit);
  revalidatePath('/customers', 'layout');
}

/**
 * Saves the nine measures as a new version of a person's measurements. The form shows the
 * sanity warnings as the values are typed; the save never waits on them (brief rule 2).
 */
export async function saveMeasurementsAction(customerId: string, profileId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await allowed(measures);
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('customers');
  const unit = form.choice('unit', UNITS);
  const source = form.choice('source', FORM_SOURCES);
  if (!unit || !source) return form.refused();

  const typed = Object.fromEntries(MEASURES.map((m) => [m, form.raw(m)])) as Record<Measure, string>;
  const basedOn = form.raw('basedOn') || null;
  const result = await saveMeasurements(viewer, customerId, profileId, { typed, unit, source, basedOn }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') {
      revalidatePath('/customers', 'layout');
      return form.savedBefore();
    }
    if (result.reason === 'invalid') {
      const range = rangeText(unit, t);
      for (const [m, reason] of Object.entries(result.errors)) form.fail(m, reason === 'range' ? range : t('measurements.format'));
      return form.refused();
    }
    if (result.reason === 'unchanged') return { status: 'error', message: t('measurements.unchanged'), values: form.values() };
    return form.refused(t('form.notFound'));
  }
  revalidatePath('/customers', 'layout');
  return { status: 'success', message: result.first ? t('measurements.savedFirst') : t('measurements.saved', { count: result.changed.length }) };
}

function rangeText(unit: Unit, t: Awaited<ReturnType<typeof getTranslations<'customers'>>>): string {
  const mm = { min: MEASURE_LIMITS_CM.min * 10, max: MEASURE_LIMITS_CM.max * 10 };
  return t('measurements.range', { min: fromMm(mm.min, unit), max: fromMm(mm.max, unit), unit: t(`units.${unit}`) });
}

/**
 * The quick check of out-of-date measurements: three measures again, in centimetres. Once it
 * is saved the measurements are valid and the check leaves the page, so its answer comes back
 * in the address.
 */
export async function quickCheckAction(customerId: string, profileId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await allowed(measures);
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('customers');
  const typed = Object.fromEntries(QUICK_CHECK.measures.map((m) => [m, form.raw(m)])) as Record<(typeof QUICK_CHECK.measures)[number], string>;
  const result = await saveQuickCheck(viewer, customerId, profileId, typed, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') {
      revalidatePath('/customers', 'layout');
      return form.savedBefore(`/customers/${customerId}?p=${profileId}#passport`);
    }
    if (result.reason === 'invalid') {
      for (const [m, reason] of Object.entries(result.errors)) form.fail(m, reason === 'range' ? t('quick.range') : t('measurements.format'));
      return form.refused(t('quick.invalid'));
    }
    return form.refused(result.reason === 'notMeasured' ? t('quick.notMeasured') : t('form.notFound'));
  }
  revalidatePath('/customers', 'layout');
  redirect(`/customers/${customerId}?p=${profileId}&checked=${result.bigChange ? 'big' : 'ok'}`);
}

/** Adds a person to a customer (profileId null) or changes one. */
export async function saveProfileAction(customerId: string, profileId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await allowed(opensCustomers);
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('customers');
  const name = form.text('name', { required: true });
  const relation = form.choice('relation', RELATIONS);
  const years = birthYearRange(riyadhYear(new Date()));
  const birthYear = form.int('birthYear', years);
  if (!form.ok || !name || !relation) return form.refused();

  const result = await saveProfile(viewer, customerId, profileId, { name, relation, birthYear }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return form.savedBefore(`/customers/${customerId}?p=${result.saved.id}`);
    return form.refused(result.reason === 'tooMany' ? t('profile.tooMany', { max: PROFILES_MAX }) : t('form.notFound'));
  }
  revalidatePath('/customers', 'layout');
  if (profileId === null) redirect(`/customers/${customerId}?p=${result.id}&added=1`);
  return { status: 'success', message: t('profile.saved') };
}

export async function removeProfileAction(customerId: string, profileId: string, _: FormState): Promise<FormState> {
  const viewer = await allowed(opensCustomers);
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customers');
  const result = await removeProfile(viewer, customerId, profileId);
  if (!result.ok) return { status: 'error', message: result.reason === 'notFound' ? t('form.notFound') : t(`profile.${result.reason}`) };
  revalidatePath('/customers', 'layout');
  redirect(`/customers/${customerId}`);
}

/** Deletes a customer and their data on their request. The owner's. */
export async function deleteCustomerAction(customerId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await allowed((v) => canManageShop(v.role));
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('customers');
  if (!form.checkbox('confirm')) {
    form.fail('confirm', t('delete.mustConfirm'));
    return form.refused();
  }
  const result = await deleteCustomer(viewer, customerId);
  if (!result.ok) {
    if (result.reason === 'notFound') return form.refused(t('form.notFound'));
    const locale = await getLocale();
    return form.refused(result.reason === 'owed' ? t('delete.owed', { amount: formatMoney(result.amount, locale) }) : t('delete.open', { count: result.count }));
  }
  // Every page that lists the customer, their orders or their invoices.
  revalidatePath('/', 'layout');
  redirect(`/customers?deleted=${result.kept ? 'kept' : '1'}`);
}
