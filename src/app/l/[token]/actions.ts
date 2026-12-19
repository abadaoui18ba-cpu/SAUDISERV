'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import type { FormState } from '@/components/forms/state';
import { CHANGE_NOTE_MAX, CHANGE_REQUESTS_PER_LINK } from '@/domain/design';
import { DESIGN_IMAGE, SIGNATURE } from '@/domain/image';
import { drawnFile } from '@/server/form';
import { approveByLink, requestChange } from '@/server/links';

/*
 * The customer's answers on their approval link. There is no sign-in: the token is the key,
 * and the services check it, the link's state and the price again on every call.
 */

/** The page then shows what is true now: the approval, the new price, or why the link stopped. */
const showNow = () => revalidatePath('/l/[token]', 'page');

/** The customer approves the version on the link with their signature. */
export async function approveLinkAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('customerLink.approval');
  const [signature, image] = await Promise.all([drawnFile(formData.get('signature'), SIGNATURE.maxBytes), drawnFile(formData.get('image'), DESIGN_IMAGE.maxBytes)]);
  if (!signature) return { status: 'error', message: t('errors.signature') };
  if (!image) return { status: 'error', message: t('errors.image') };
  const shown = Number(formData.get('shownTotal'));

  const result = await approveByLink(token, Number.isSafeInteger(shown) ? shown : -1, { signature, image });
  showNow();
  if (result.ok) return { status: 'success', message: (await getTranslations('studio.screen'))('approved') };
  switch (result.reason) {
    case 'notFound':
    case 'closed':
      return { status: 'error', message: t('errors.closed') };
    case 'approved':
    case 'priceChanged':
    case 'signature':
    case 'image':
      return { status: 'error', message: t(`errors.${result.reason}`) };
    case 'noPrice':
    case 'notOffered':
      return { status: 'error', message: t('cantApprove') };
    default:
      return { status: 'error', message: t('errors.failed') };
  }
}

/** The customer asks for a change, with a note for the shop. */
export async function requestChangeAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('customerLink.approval');
  const typed = formData.get('note');
  const note = typeof typed === 'string' ? typed : '';

  const result = await requestChange(token, note);
  if (result.ok) {
    showNow();
    return { status: 'success', message: t('changeSent') };
  }
  switch (result.reason) {
    case 'note':
      return { status: 'error', errors: { note: t('errors.note', { max: CHANGE_NOTE_MAX }) }, values: { note } };
    case 'limit':
      return { status: 'error', message: t('errors.limit', { max: CHANGE_REQUESTS_PER_LINK }), values: { note } };
    default:
      showNow();
      return { status: 'error', message: t('errors.closed') };
  }
}
