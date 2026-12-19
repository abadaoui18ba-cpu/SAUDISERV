import 'server-only';
import { headers } from 'next/headers';

/**
 * The caller's network address, for the per-address limit on sign-in codes. It comes from
 * the proxy in front of the app (X-Forwarded-For, first entry, or X-Real-IP); without one
 * the per-number limits still apply.
 */
export async function clientAddress(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || h.get('x-real-ip')?.trim() || null;
}

export async function userAgent(): Promise<string | null> {
  return (await headers()).get('user-agent');
}
