'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import type { CounterState, SendState } from '@/components/studio/state';
import { SPEC_FIELDS, type SpecField, type SpecProblem } from '@/domain/catalog';
import { maskedMobile, mobileTail } from '@/domain/customer';
import { designNumber } from '@/domain/design';
import { DESIGN_IMAGE, SIGNATURE } from '@/domain/image';
import { canDesign } from '@/domain/roles';
import { approveAtCounter, copyDesign, createDesign, isCounterTarget, LINKS_PER_DAY, saveDesign, sendDesign, stopLink, type SaveDesignResult, type SpecInput } from '@/server/designs';
import { drawnFile, FormReader, sendOf } from '@/server/form';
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
    case 'savedBefore': {
      // What was saved is behind the link; the studio keeps the choices made since.
      const { values: _values, ...answer } = form.savedBefore(`/studio/${result.saved.id}`);
      return answer;
    }
  }
}

/** Saves a new design for one of the customer's people, then opens it. */
export async function createDesignAction(customerId: string, profileId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const result = await createDesign(viewer, customerId, profileId, specInput(form), form.send());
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
  const result = await saveDesign(viewer, id, Number.isInteger(revision) ? revision : -1, specInput(form), form.send());
  if (!result.ok) return refusedSave(form, result, id);
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  const t = await getTranslations('studio.save');
  return { status: 'success', message: result.newVersion ? t('newVersion', { version: result.version }) : t('saved') };
}

/** The same design as a new draft, to change its colour (the prototype's "copy in another colour"). */
export async function copyDesignAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const result = await copyDesign(viewer, id, sendOf(formData));
  if (!result.ok) return { status: 'error', message: (await getTranslations('studio.save'))('notFound') };
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  redirect(`/studio/${result.id}?saved=copy`);
}

/** Sends the saved version for approval: a private link in a message to the customer. */
export async function sendDesignAction(id: string, _: SendState, formData: FormData): Promise<SendState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const revision = Number(formData.get('revision'));
  const result = await sendDesign(viewer, id, Number.isInteger(revision) ? revision : -1, sendOf(formData));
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
  // The shop sends it itself (decision 342): the message shows under the button, its link in it.
  if (result.byHand) return { status: 'success', message: t('send.ready') };
  const tail = mobileTail(result.mobile);
  const sentTo = tail ? t('send.sentTo', { mobile: maskedMobile(tail) }) : '';
  return { status: 'success', message: `${t('send.sent')} ${sentTo}`.trim(), url: result.url };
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

/**
 * The customer approves on the shop's screen, with a signature: the choices as the screen
 * showed them are saved (starting the next version if the customer had seen this one, or
 * creating the design) and approved in one go.
 */
export async function approveAtCounterAction(
  target: { id: string } | { customerId: string; profileId: string },
  _: CounterState,
  formData: FormData,
): Promise<CounterState> {
  const viewer = await studioViewer();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('studio.screen.errors');
  if (!isCounterTarget(target)) return { status: 'error', message: t('notFound') };
  const form = await FormReader.from(formData);
  const [signature, image] = await Promise.all([drawnFile(formData.get('signature'), SIGNATURE.maxBytes), drawnFile(formData.get('image'), DESIGN_IMAGE.maxBytes)]);
  if (!signature) return { status: 'error', message: t('signature') };
  if (!image) return { status: 'error', message: t('image') };
  const shownTotal = Number(form.raw('shownTotal'));
  const revision = Number(form.raw('revision'));
  const input = specInput(form);

  const result = await approveAtCounter(
    viewer,
    'id' in target ? { id: target.id, revision: Number.isInteger(revision) ? revision : -1, input } : { ...target, input },
    Number.isSafeInteger(shownTotal) ? shownTotal : -1,
    { signature, image },
    form.send(),
  );
  if (!result.ok) {
    // The page gets today's prices, so the screen shows the price the customer would approve.
    if (result.reason === 'priceChanged') revalidatePath('/studio', 'layout');
    switch (result.reason) {
      case 'stale':
      case 'priceChanged':
      case 'approved':
      case 'noPrice':
      case 'notOffered':
      case 'invalid':
      case 'signature':
      case 'image':
      case 'notFound':
        return { status: 'error', message: t(result.reason) };
      default:
        return { status: 'error', message: t('failed') };
    }
  }
  revalidatePath('/studio', 'layout');
  revalidatePath('/customers', 'layout');
  return {
    status: 'success',
    message: (await getTranslations('studio.screen'))('approved'),
    design: { id: result.id, number: designNumber(result.number), version: result.version },
  };
}
