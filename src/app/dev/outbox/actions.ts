'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/server/ids';
import { recordReport } from '@/server/sending';
import { devOutboxOpen } from '@/server/sms';

/**
 * The development outbox's stand-in for a provider's delivery report: the message behind a row
 * was delivered, or wasn't. Open only where the outbox page is.
 */
export async function reportDevMessageAction(formData: FormData): Promise<void> {
  const key = formData.get('key');
  if (!devOutboxOpen(typeof key === 'string' ? key : null)) return;
  const id = formData.get('id');
  const report = formData.get('report');
  if (!isUuid(id) || (report !== 'delivered' && report !== 'failed')) return;
  await recordReport('dev', id, report);
  revalidatePath('/dev/outbox');
}
