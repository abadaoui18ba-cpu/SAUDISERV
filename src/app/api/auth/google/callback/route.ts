import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { accountIsOff, signInWithGoogle } from '@/server/auth/accounts';
import { finishGoogleSignIn, googleConfigured } from '@/server/auth/google';
import { listMemberships } from '@/server/auth/memberships';
import { startSession } from '@/server/auth/session';
import { syncPreferencesAtSignIn } from '@/server/preferences';
import { userAgent } from '@/server/request';

/**
 * Where Google sends the browser back (decisions 258 and 263): signs in to the account Google
 * says is the person's, or makes it. Then the invitation page the person came from, their only
 * shop (unless paused), the choice of shops, or, with none, the page that makes one. A refusal goes
 * back to the page the person started from, which says why; an account Khayt's team turned off, to
 * the page that says so (decision 282).
 */
export async function GET(request: NextRequest) {
  if (!googleConfigured()) return new Response(null, { status: 404 });
  const answer = await finishGoogleSignIn(request.nextUrl.searchParams);
  if (!answer.ok) refused(answer.next, answer.reason);
  const account = await signInWithGoogle(answer.identity);
  if (!account.ok) refused(answer.next, 'taken');
  if (await accountIsOff(account.userId)) redirect('/sign-in/off');

  const memberships = answer.next ? [] : await listMemberships({ userId: account.userId });
  const tenantId = memberships.length === 1 && !memberships[0]?.paused ? (memberships[0]?.tenantId ?? null) : null;
  await startSession({ userId: account.userId, userAgent: await userAgent(), activeTenantId: tenantId });
  await syncPreferencesAtSignIn(account.userId);
  redirect(answer.next ?? (tenantId ? '/' : memberships.length ? '/sign-in/shop' : '/sign-up'));
}

/** Back to the page the person started from, which says why. */
function refused(next: string | null, reason: 'cancelled' | 'failed' | 'unverified' | 'taken'): never {
  redirect(`${next ?? '/sign-in'}?google=${reason}`);
}
