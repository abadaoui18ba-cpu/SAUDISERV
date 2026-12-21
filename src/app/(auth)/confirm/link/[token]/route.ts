import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { WELCOME_PATH } from '@/domain/accounts';
import { confirmEmailLink } from '@/server/auth/emails';
import { currentSession } from '@/server/auth/session';

/**
 * The button in a confirmation email (decision 301): confirms the address, never signs in. The
 * browser signed in to that account goes on to the welcome page, which opens a new shop's trial
 * ticket, or else the account's home; any other browser is told the address is confirmed and
 * offered sign-in. A link that no longer works says so, with how to get a new one.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const confirmed = await confirmEmailLink(token);
  if (!confirmed.ok) redirect('/confirm/done?link=closed');
  const session = await currentSession();
  redirect(session?.userId === confirmed.userId ? WELCOME_PATH : '/confirm/done');
}
