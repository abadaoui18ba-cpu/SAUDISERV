'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { riyadhTime } from '@/domain/calendar';
import { formatTime } from '@/i18n/format';
import { changePiece } from '@/server/production-forms';
import { clockWorker, currentDevice, deviceActor, lockDevice, unlockWorker } from '@/server/workshop';

/*
 * The workshop tablet's actions. None takes a person from the page: the tablet is the one its
 * cookie names, and the worker is the one signed in on it with their PIN, while their time lasts.
 */

/** A worker opens their screen with their PIN. */
export async function unlockAction(_state: FormState, data: FormData): Promise<FormState> {
  const device = await currentDevice();
  if (!device || device.paused || device.locked) redirect('/workshop');
  const result = await unlockWorker(device, String(data.get('staffId') ?? ''), String(data.get('pin') ?? ''));
  if (result.ok) redirect('/workshop');
  const [t, locale] = await Promise.all([getTranslations('production.workshop.answers'), getLocale()]);
  const message = (() => {
    switch (result.reason) {
      case 'wrong':
        return result.stopped ? t('stopped') : t('wrong', { count: result.triesLeft });
      case 'wait':
        return t('wait', { time: formatTime(riyadhTime(result.until), locale) });
      case 'stopped':
        return t('stopped');
      case 'noPin':
        return t('noPin');
      case 'invalid':
        return t('invalid');
      case 'notFound':
        return t('notFound');
    }
  })();
  return { status: 'error', message, errors: { pin: message } };
}

/** The worker is done: the tablet goes back to the names. */
export async function lockAction(): Promise<void> {
  const device = await currentDevice();
  if (device) await lockDevice(device);
  redirect('/workshop');
}

/** The worker signed in on the tablet comes in, or goes home, when the shop follows it (the People section). */
export async function clockAction(kind: 'in' | 'out', _state: FormState, _data: FormData): Promise<FormState> {
  const actor = await deviceActor(await currentDevice());
  if (!actor) redirect('/workshop?ended=1');
  const done = await clockWorker(actor, kind === 'out' ? 'out' : 'in');
  revalidatePath('/workshop');
  const t = await getTranslations('production.workshop.clock');
  return done ? { status: 'success', message: t(kind === 'out' ? 'savedOut' : 'savedIn') } : { status: 'error', message: t('already') };
}

/** A change on a piece by the worker signed in on the tablet. */
export async function workshopPieceAction(_state: FormState, data: FormData): Promise<FormState> {
  const actor = await deviceActor(await currentDevice());
  // Their time ran out: the names again, saying why.
  if (!actor) redirect('/workshop?ended=1');
  const answer = await changePiece(actor, data);
  if (answer.status === 'success') revalidatePath('/workshop');
  return answer;
}
