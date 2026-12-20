import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from '@/i18n/config';
import { googleConfigured, startGoogleSignIn } from '@/server/auth/google';

/**
 * "Continue with Google" (decision 263): sends the browser to Google's page, in the page's
 * language. `next`: the invitation page to come back to. Not found while Google isn't set up.
 */
export async function GET(request: NextRequest) {
  if (!googleConfigured()) return new Response(null, { status: 404 });
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  redirect(await startGoogleSignIn({ next: request.nextUrl.searchParams.get('next'), locale: isLocale(chosen) ? chosen : DEFAULT_LOCALE }));
}
