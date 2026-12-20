'use server';

import { revalidatePath } from 'next/cache';
import type { FormState } from '@/components/forms/state';
import { changePiece } from '@/server/production-forms';
import { requireViewer } from '@/server/viewer';

/**
 * A change on a piece by a signed-in person: the board, an order's production, a worker's screen.
 * The services decide what the person may do; every page that shows production follows.
 */
export async function productionAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const answer = await changePiece(viewer, data);
  if (answer.status === 'success') revalidatePath('/', 'layout');
  return answer;
}
