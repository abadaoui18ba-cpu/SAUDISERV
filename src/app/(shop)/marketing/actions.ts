'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { TEMPLATE_MAX } from '@/domain/messages';
import { runsReach, sendsReach } from '@/domain/modules/reach/access';
import { EVERY_LIMITS, OFFER_NAME_MAX } from '@/domain/modules/reach/card';
import { OCCASION_NOTE_MAX, OCCASION_PIECES_MAX } from '@/domain/modules/reach/groups';
import { EXPECTED_MAX } from '@/domain/modules/reach/season';
import { CAMPAIGN_NAME_MAX, NAME_MARK } from '@/domain/modules/reach/texts';
import { toLatinDigits } from '@/domain/phone';
import type { Role } from '@/domain/roles';
import { FormReader } from '@/server/form';
import { stopCampaign, writeCampaign } from '@/server/modules/reach/campaigns';
import { addOccasion, setOccasion } from '@/server/modules/reach/occasions';
import { saveOffer, switchOffer } from '@/server/modules/reach/offers';
import { saveSeason } from '@/server/modules/reach/season';
import { requireModule, type Viewer } from '@/server/viewer';

/* The marketing's forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when this part is theirs, else the answer that says it isn't. */
async function allowed(part: (role: Role) => boolean = runsReach): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('reach');
  return part(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the order form, a customer's page, the owner's reminders. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('reach.errors');

/** A whole number as typed, in either digits: null when nothing was, NaN when it is something else. */
function whole(typed: string): number | null {
  const digits = toLatinDigits(typed).trim();
  return digits === '' ? null : /^\d{1,6}$/.test(digits) ? Number(digits) : Number.NaN;
}

/** The answer when what a button was about is gone or can't be done any more: the page shows how things stand now. */
async function gone(formData: FormData, key: 'gone' | 'hasCard' | 'over' = 'gone'): Promise<FormState> {
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  revalidatePath('/', 'layout');
  return form.refused(t(key));
}

export async function seasonAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveSeason(viewer, { lastDay: form.raw('lastDay'), expected: whole(form.raw('expected')) });
  if (result.ok) finish('/marketing?done=season');
  if (result.reason === 'far') return gone(formData);
  if (result.problems.lastDay) form.fail('lastDay', t(result.problems.lastDay === 'past' ? 'past' : 'lastDay'));
  if (result.problems.expected) form.fail('expected', t('expected', { max: EXPECTED_MAX }));
  return form.refused();
}

export async function campaignAction(group: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await writeCampaign(viewer, { group, name: form.raw('name'), bodyAr: form.raw('bodyAr'), bodyEn: form.raw('bodyEn') }, form.send());
  if (result.ok) finish(`/marketing/campaigns/${result.id}?done=written`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/marketing/campaigns/${result.saved.id}`);
  if (result.reason !== 'invalid') return form.refused(t(result.reason === 'nobody' ? 'nobody' : 'gone'));
  const { name, bodyAr, bodyEn } = result.problems;
  if (name) form.fail('name', name === 'tooLong' ? t('long', { max: CAMPAIGN_NAME_MAX }) : t('name'));
  for (const [field, problem] of [['bodyAr', bodyAr], ['bodyEn', bodyEn]] as const) {
    if (problem) form.fail(field, problem === 'tooLong' ? t('long', { max: TEMPLATE_MAX }) : problem === 'braces' ? t('braces', { mark: NAME_MARK }) : t('words'));
  }
  return form.refused();
}

export async function stopCampaignAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await stopCampaign(viewer, id);
  return result.ok ? finish(`/marketing/campaigns/${id}?done=stopped`) : gone(formData);
}

export async function offerAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveOffer(
    viewer,
    id,
    { kind: form.raw('kind'), nameAr: form.raw('nameAr'), nameEn: form.raw('nameEn'), percent: whole(form.raw('percent').replace(/[%٪]/g, '')), every: whole(form.raw('every')), until: form.raw('until') },
    form.send(),
  );
  if (result.ok) finish(`/marketing?tab=offers&done=${id ? 'offerSaved' : 'offerAdded'}`);
  if (result.reason === 'savedBefore') return form.savedBefore('/marketing?tab=offers');
  if (result.reason === 'gone') return gone(formData);
  const { kind, nameAr, nameEn, percent, every, until } = result.problems;
  if (kind) form.fail('kind', t(kind === 'hasCard' ? 'hasCard' : 'kind'));
  if (nameAr) form.fail('nameAr', nameAr === 'tooLong' ? t('long', { max: OFFER_NAME_MAX }) : t('offerName'));
  if (nameEn) form.fail('nameEn', t('long', { max: OFFER_NAME_MAX }));
  if (percent) form.fail('percent', t('percent'));
  if (every) form.fail('every', t('every', EVERY_LIMITS));
  if (until) form.fail('until', t(until === 'past' ? 'past' : 'day'));
  return form.refused();
}

export async function offerSwitchAction(id: string, on: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await switchOffer(viewer, id, on);
  return result.ok ? finish(`/marketing?tab=offers&done=${on ? 'offerOn' : 'offerOff'}`) : gone(formData, result.reason);
}

export async function addOccasionAction(customerId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sendsReach);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await addOccasion(viewer, customerId, { kind: form.raw('kind'), day: form.raw('day'), pieces: whole(form.raw('pieces')), note: form.raw('note'), remind: form.checkbox('remind') }, form.send());
  if (result.ok) finish('/marketing?tab=family&done=occasion');
  if (result.reason === 'savedBefore') return form.savedBefore('/marketing?tab=family');
  if (result.reason === 'gone') return gone(formData);
  const { kind, day, pieces, note } = result.problems;
  if (kind) form.fail('kind', t('kind'));
  if (day) form.fail('day', t(day === 'past' ? 'tomorrow' : day === 'far' ? 'far' : 'day'));
  if (pieces) form.fail('pieces', t('pieces', { max: OCCASION_PIECES_MAX }));
  if (note) form.fail('note', t('long', { max: OCCASION_NOTE_MAX }));
  return form.refused();
}

export async function occasionAction(id: string, what: 'reminded' | 'closed', _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sendsReach);
  if (no) return no;
  // A bound value comes back from the browser: only these two are done.
  if (what !== 'reminded' && what !== 'closed') return gone(formData);
  return (await setOccasion(viewer, id, what)) ? finish(`/marketing?tab=family&done=${what === 'reminded' ? 'reminded' : 'aside'}`) : gone(formData);
}
