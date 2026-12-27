'use server';

import { revalidatePath } from 'next/cache';
import { changeByHand, HAND_CHANGES, sendsLinks, type HandChange } from '@/server/messages';
import { requireViewer } from '@/server/viewer';

/**
 * What someone at the shop did with a message it sends itself (decision 342): sent it, put it back,
 * or chose not to send it. Every page that lists messages follows.
 */
export async function handMessageAction(id: string, change: HandChange): Promise<{ ok: boolean }> {
  const viewer = await requireViewer();
  if (!sendsLinks(viewer) || !(HAND_CHANGES as readonly unknown[]).includes(change)) return { ok: false };
  const result = await changeByHand(viewer, id, change);
  revalidatePath('/', 'layout');
  return result;
}
