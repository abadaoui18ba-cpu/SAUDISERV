'use server';

import { revalidatePath } from 'next/cache';
import { optOut } from '@/server/messages';

/*
 * The customer stops the shop's offers from the link in an offer (rule 12). There is no
 * sign-in: the token is the key, and the service checks it. Opening the page changes nothing;
 * only this, sent from its button, does.
 */
export async function stopOffersAction(token: string): Promise<void> {
  await optOut(token);
  // The page then shows what is true now: offers stopped, or the link gone.
  revalidatePath('/o/[token]', 'page');
}
