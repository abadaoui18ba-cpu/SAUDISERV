import 'server-only';
import { headers } from 'next/headers';
import { env } from './env';

/**
 * The caller's network address, for the per-address limit on sign-in codes. Each proxy in
 * front of the app adds the address it was reached from to the end of X-Forwarded-For, and
 * anything before those entries came from the caller, who can write what they like there. So
 * the address is the entry TRUSTED_PROXY_HOPS places from the end (1, the last, behind one
 * proxy); without a proxy Next.js fills the header from the connection when the caller sent
 * none. Without an address the per-number limits still apply.
 */
export function addressFrom(forwardedFor: string | null, hops: number): string | null {
  const entries = (forwardedFor ?? '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  if (!entries.length) return null;
  return entries[Math.max(0, entries.length - hops)] ?? null;
}

export async function clientAddress(): Promise<string | null> {
  return addressFrom((await headers()).get('x-forwarded-for'), env().TRUSTED_PROXY_HOPS);
}

export async function userAgent(): Promise<string | null> {
  return (await headers()).get('user-agent');
}
