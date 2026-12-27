import 'server-only';
import { redirect } from 'next/navigation';
import { confirmPath } from '@/domain/email';
import { sessionToConfirm } from './session';

/**
 * Sends a session whose account must confirm its email address to /confirm, keeping the
 * invitation page it was going to (decision 267). Kept apart from session.ts, which the job worker
 * loads (through the record of visits): the worker must not load Next's navigation.
 */
export async function confirmFirst(next?: unknown): Promise<void> {
  if (await sessionToConfirm()) redirect(confirmPath(next));
}
