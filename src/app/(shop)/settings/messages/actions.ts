'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { riyadhTime } from '@/domain/calendar';
import { DEFAULT_TEMPLATES, isServiceKey, REMINDER_TIMES, TEMPLATE_NAME_MAX } from '@/domain/messages';
import { canManageShop } from '@/domain/roles';
import { formatTime } from '@/i18n/format';
import { FormReader } from '@/server/form';
import {
  deleteMarketingTemplate,
  MARKETING_MAX,
  OUTBOX_FILTERS,
  retryMessage,
  saveMarketingTemplate,
  saveReminderTime,
  saveServiceTemplate,
  sendMarketing,
  setTemplateEnabled,
  stopMessage,
  type SaveTemplateResult,
  type TemplateFieldProblem,
} from '@/server/messages';
import { requireViewer, type Viewer } from '@/server/viewer';

/**
 * The customer messages in Setup, and the outbox. The services check the owner rule again; this
 * only turns a refusal into a message instead of an error page.
 */
async function owner(): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (canManageShop(viewer.role)) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;

type T = Awaited<ReturnType<typeof getTranslations<'customerMessages'>>>;

function problemText(t: T, problem: TemplateFieldProblem): string {
  switch (problem.kind) {
    case 'empty':
      return t('problems.empty');
    case 'tooLong':
      return t('problems.tooLong', { max: problem.max });
    case 'unknown':
      return t('problems.unknown', { name: `{${problem.name}}` });
    case 'brace':
      return t('problems.brace', { example: '{no}' });
    case 'missing':
      return t('problems.missing', { name: `{${problem.name}}`, label: t(`placeholders.${problem.name}`) });
    case 'name':
      return problem.problem === 'empty' ? t('problems.nameEmpty') : t('problems.tooLong', { max: TEMPLATE_NAME_MAX });
  }
}

/** The form sent back with each language's problem under its own field. */
function refusedTemplate(form: FormReader, t: T, result: Extract<SaveTemplateResult, { reason: 'invalid' }>): FormState {
  for (const [field, problem] of Object.entries(result.problems)) if (problem) form.fail(field, problemText(t, problem));
  return form.refused();
}

/** Saves a service message's words, or puts back the original wording (intent reset). */
export async function saveServiceTemplateAction(key: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages');
  if (!isServiceKey(key)) return { status: 'error', message: t('notFound') };
  const form = await FormReader.from(formData);
  const original = DEFAULT_TEMPLATES[key];
  const reset = form.raw('intent') === 'reset';
  const result = await saveServiceTemplate(viewer, key, reset ? { bodyAr: original.bodyAr, bodyEn: original.bodyEn } : { bodyAr: form.raw('bodyAr'), bodyEn: form.raw('bodyEn') });
  if (!result.ok) return result.reason === 'notFound' ? { status: 'error', message: t('notFound') } : refusedTemplate(form, t, result);
  revalidatePath('/settings/messages');
  redirect(`/settings/messages?saved=${key}#tpl-${key}`);
}

/** Switches a service message on or off; off stops those of its kind still waiting. */
export async function toggleTemplateAction(key: string, enabled: boolean, _: FormState, __: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages');
  const result = await setTemplateEnabled(viewer, key, enabled);
  if (!result.ok) return { status: 'error', message: t('notFound') };
  revalidatePath('/settings/messages');
  const words = (word: 'on' | 'off') => t(result.byHand ? `byHand.switched.${word}` : `switched.${word}`);
  if (enabled) return { status: 'success', message: words('on') };
  if (!result.stopped) return { status: 'success', message: words('off') };
  return { status: 'success', message: t(result.byHand ? 'byHand.switched.offStopped' : 'switched.offStopped', { count: result.stopped }) };
}

/** When the fitting reminder goes, the day before. */
export async function saveReminderTimeAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const time = form.choice('reminderTime', REMINDER_TIMES);
  if (!form.ok || !time) return form.refused();
  const result = await saveReminderTime(viewer, time);
  if (!result.ok) return form.refused();
  revalidatePath('/settings/messages');
  return { status: 'success', message: (await getTranslations('customerMessages'))(result.byHand ? 'byHand.reminder.saved' : 'reminder.saved') };
}

/** Adds an offer (id null) or changes one. */
export async function saveOfferAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages');
  const form = await FormReader.from(formData);
  const result = await saveMarketingTemplate(
    viewer,
    id,
    { nameAr: form.raw('nameAr'), nameEn: form.raw('nameEn'), bodyAr: form.raw('bodyAr'), bodyEn: form.raw('bodyEn') },
    form.send(),
  );
  if (!result.ok) {
    if (result.reason === 'notFound') return { status: 'error', message: t('offers.errors.notFound') };
    if (result.reason === 'invalid') return refusedTemplate(form, t, result);
    revalidatePath('/settings/messages');
    return form.savedBefore();
  }
  revalidatePath('/settings/messages');
  const saved = 'id' in result ? result.id : id;
  redirect(`/settings/messages?saved=offer#offer-${saved}`);
}

export async function deleteOfferAction(id: string, _: FormState, __: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const result = await deleteMarketingTemplate(viewer, id);
  if (!result.ok) return { status: 'error', message: (await getTranslations('customerMessages'))('offers.errors.notFound') };
  revalidatePath('/settings/messages');
  redirect(`/settings/messages?deleted=offer${result.stopped ? `&stopped=${result.stopped}` : ''}#offers`);
}

/** Sends an offer to every customer who agreed to receive offers (rule 12). */
export async function sendOfferAction(id: string, _: FormState, __: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages');
  const result = await sendMarketing(viewer, id);
  if (!result.ok) {
    switch (result.reason) {
      case 'notFound':
        return { status: 'error', message: t('offers.errors.notFound') };
      case 'nobody':
        return { status: 'error', message: t('offers.errors.nobody') };
      case 'tooMany':
        return { status: 'error', message: t('offers.errors.tooMany', { max: MARKETING_MAX }) };
      case 'tooSoon':
        return { status: 'error', message: t('offers.errors.tooSoon', { hours: result.hours }) };
      case 'noService':
        return { status: 'error', message: t('offers.errors.noService') };
    }
  }
  revalidatePath('/settings/messages');
  // Outside the day's hours the offer waits: the page says from when.
  const later = result.sendAt.getTime() > Date.now() + 60_000 ? `&from=${riyadhTime(result.sendAt)}` : '';
  redirect(`/settings/messages?sent=${result.count}${later}#offer-${id}`);
}

/* ---------- the outbox ---------- */

const outboxPath = (formData: FormData) => {
  const show = formData.get('show');
  return `/settings/messages/outbox${typeof show === 'string' && (OUTBOX_FILTERS as readonly string[]).includes(show) && show !== 'all' ? `?show=${show}` : ''}`;
};

/** Tries a failed message again, now. */
export async function retryMessageAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages.outbox');
  const result = await retryMessage(viewer, id);
  revalidatePath(outboxPath(formData));
  if (!result.ok) return { status: 'error', message: t(result.reason) };
  if (result.byHand) return { status: 'success', message: (await getTranslations('customerMessages'))('byHand.retried') };
  const later = result.sendAt.getTime() > Date.now() + 60_000;
  return { status: 'success', message: later ? t('retriedAt', { time: formatTime(riyadhTime(result.sendAt), await getLocale()) }) : t('retried') };
}

/** Stops a message still waiting to go. */
export async function stopMessageAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages.outbox');
  const result = await stopMessage(viewer, id);
  revalidatePath(outboxPath(formData));
  return result.ok ? { status: 'success', message: t('stopped') } : { status: 'error', message: t('changed') };
}
