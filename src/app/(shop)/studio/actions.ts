'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import type { SendState } from '@/components/studio/state';
import { SPEC_FIELDS, type SpecField, type SpecProblem } from '@/domain/catalog';
import { maskedMobile, mobileTail } from '@/domain/customer';
import { canDesign } from '@/domain/roles';
import { copyDesign, createDesign, LINKS_PER_DAY, saveDesign, sendDesign, stopLink, type SaveDesignResult, type SpecInput } from '@/server/designs';
import { FormReader } from '@/server/form';
import { requireViewer, type Viewer } from '@/server/viewer';

/**
 * The studio's actions. The services check every permission and rule again; this turns a
 * refusal into a message instead of an error page.
 */
async function studioViewer(): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (canDesign(viewer.role)) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;

/** The studio's choices as posted. A colour the customer brought wins over the card. */
function specInput(form: FormReader): SpecInput {
  const input: SpecInput = Object.fromEntries(SPEC_FIELDS.map((f) => [f, form.raw(f)]));
  const brought = form.raw('customColour').trim();
  if (brought) input.colour = brought;
  return input;
}

type SaveRefusal = Exclude<SaveDesignResult, { ok: true }>;

async function refusedSave(form: FormReader, result: SaveRefusal, designId: string | null): Promise<FormState> {
  const t = await getTranslations('studio.save');
  switch (result.reason) {
    case 'invalid': {
      const brought = form.raw('customColour').trim() !== '';
      for (const [field, problem] of Object.entries(result.problems) as [SpecField, SpecProblem][]) {
        form.fail(field === 'colour' && brought ? 'customColour' : field, t(`problems.${problem}`));
      }
      return { status: 'error', message: t('invalid'), errors: form.errors };
    }
    case 'stale':
      return { status: 'error', message: t('stale'), link: designId ? { href: `/studio/${designId}`, label: t('reload') } : undefined };
    case 'unchanged':
      return { status: 'error', message: t('unchanged') };
    case 'notFound':
      return { status: 'error', message: t('notFound') };
  }
}

/** Saves a new design for one of the customer's people, then opens it. */
export async function createDesignAction(customerId: string, profileId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const result = await createDesign(viewer, customerId, profileId, specInput(form));
  if (!result.ok) return refusedSave(form, result, null);
  revalidatePath('/studio', 'layout');
  revalidatePath(`/customers/${customerId}`);
  redirect(`/studio/${result.id}?saved=new`);
}

/** Saves the studio's choices; once the customer has seen the version, they start the next one. */
export async function saveDesignAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const revision = Number(form.raw('revision'));
  const result = await saveDesign(viewer, id, Number.isInteger(revision) ? revision : -1, specInput(form));
  if (!result.ok) return refusedSave(form, result, id);
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  const t = await getTranslations('studio.save');
  return { status: 'success', message: result.newVersion ? t('newVersion', { version: result.version }) : t('saved') };
}

/** The same design as a new draft, to change its colour (the prototype's "copy in another colour"). */
export async function copyDesignAction(id: string, _: FormState): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const result = await copyDesign(viewer, id);
  if (!result.ok) return { status: 'error', message: (await getTranslations('studio.save'))('notFound') };
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  redirect(`/studio/${result.id}?saved=copy`);
}

/** Sends the saved version for approval: a private link by text message. */
export async function sendDesignAction(id: string, _: SendState, formData: FormData): Promise<SendState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const revision = Number(formData.get('revision'));
  const result = await sendDesign(viewer, id, Number.isInteger(revision) ? revision : -1);
  const t = await getTranslations('studio');
  if (!result.ok) {
    switch (result.reason) {
      case 'tooSoon':
        return { status: 'error', message: t('send.tooSoon', { seconds: result.seconds }) };
      case 'dailyLimit':
        return { status: 'error', message: t('send.dailyLimit', { max: LINKS_PER_DAY }) };
      case 'stale':
        return { status: 'error', message: t('save.stale'), link: { href: `/studio/${id}`, label: t('save.reload') } };
      case 'notFound':
        return { status: 'error', message: t('save.notFound') };
      default:
        return { status: 'error', message: t(`send.${result.reason}`) };
    }
  }
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  const tail = mobileTail(result.mobile);
  const sentTo = tail ? t('send.sentTo', { mobile: maskedMobile(tail) }) : '';
  return {
    status: result.delivered ? 'success' : 'error',
    message: result.delivered ? `${t('send.sent')} ${sentTo}`.trim() : t('send.notDelivered'),
    url: result.url,
  };
}

/** Stops the approval link, e.g. sent to the wrong number. */
export async function stopLinkAction(id: string, _: FormState): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const result = await stopLink(viewer, id);
  const t = await getTranslations('studio');
  if (!result.ok) return { status: 'error', message: result.reason === 'noLink' ? t('link.noLink') : t('save.notFound') };
  revalidatePath('/studio', 'layout');
  return { status: 'success', message: t('link.stoppedDone') };
}
