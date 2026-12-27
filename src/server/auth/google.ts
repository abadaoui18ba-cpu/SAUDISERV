import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { checkGoogleClaims, safeNext, type GoogleIdentity } from '@/domain/accounts';
import { googleRefusesBrowser } from '@/domain/browsers';
import type { Locale } from '@/i18n/config';
import { env, secureCookies } from '../env';

/*
 * Signing in with Google (decision 263): OpenID Connect's authorization code flow, with PKCE, a
 * state and a nonce that this browser keeps in a short cookie. The ID token comes straight from
 * Google's token endpoint over TLS, so its claims are checked (src/domain/accounts.ts) and its
 * signature isn't (OpenID Connect Core 3.1.3.7).
 */

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** Holds what Google's answer must match, while the person is at Google. Sent only to the two routes. */
const COOKIE = 'khayt_google';
const COOKIE_PATH = '/api/auth/google';
const COOKIE_SECONDS = 10 * 60;

export function googleConfigured(): boolean {
  const e = env();
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}

/** Whether this page may offer Google: set up, and in a browser where Google signs people in (src/domain/browsers.ts). */
export async function googleHere(): Promise<'off' | 'refused' | 'ready'> {
  if (!googleConfigured()) return 'off';
  return googleRefusesBrowser((await headers()).get('user-agent')) ? 'refused' : 'ready';
}

function client(): { id: string; secret: string } {
  const e = env();
  if (!e.GOOGLE_CLIENT_ID || !e.GOOGLE_CLIENT_SECRET) throw new Error('Google sign-in is not set up: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  return { id: e.GOOGLE_CLIENT_ID, secret: e.GOOGLE_CLIENT_SECRET };
}

/** Where Google sends the person back: it must be listed on the OAuth client in Google Cloud. */
export function googleRedirectUri(): string {
  return new URL('/api/auth/google/callback', env().APP_URL).toString();
}

interface Pending {
  state: string;
  nonce: string;
  verifier: string;
  /** An invitation's page to come back to (src/domain/accounts.ts safeNext) */
  next: string | null;
}

const random = () => randomBytes(32).toString('base64url');

function readPending(raw: string | undefined): Pending | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Pending>;
    if (typeof value.state !== 'string' || typeof value.nonce !== 'string' || typeof value.verifier !== 'string') return null;
    return { state: value.state, nonce: value.nonce, verifier: value.verifier, next: safeNext(value.next) };
  } catch {
    return null;
  }
}

/** Starts a sign-in with Google: the address of Google's page. Call from a route handler. */
export async function startGoogleSignIn(input: { next: unknown; locale: Locale }): Promise<string> {
  const pending: Pending = { state: random(), nonce: random(), verifier: random(), next: safeNext(input.next) };
  (await cookies()).set(COOKIE, JSON.stringify(pending), { httpOnly: true, sameSite: 'lax', secure: secureCookies(), path: COOKIE_PATH, maxAge: COOKIE_SECONDS });
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client().id,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // A shared counter computer: always ask which Google account.
    prompt: 'select_account',
    hl: input.locale,
  }).toString();
  return url.toString();
}

export type GoogleAnswer =
  | { ok: true; identity: GoogleIdentity; next: string | null }
  | { ok: false; reason: 'cancelled' | 'failed' | 'unverified'; next: string | null };

/** The ID token's claims, read without its signature (see above). */
function claimsOf(idToken: unknown): unknown {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Google's answer, on the callback: checks it belongs to this browser's sign-in (state), trades
 * the code for the ID token (with the PKCE verifier), and checks the token's claims. The cookie
 * is used once. Call from a route handler.
 */
export async function finishGoogleSignIn(params: URLSearchParams, fetchToken: typeof fetch = fetch): Promise<GoogleAnswer> {
  const jar = await cookies();
  const pending = readPending(jar.get(COOKIE)?.value);
  jar.set(COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: secureCookies(), path: COOKIE_PATH, maxAge: 0 });
  if (!pending || params.get('state') !== pending.state) return { ok: false, reason: 'failed', next: pending?.next ?? null };
  const next = pending.next;
  if (params.get('error')) return { ok: false, reason: params.get('error') === 'access_denied' ? 'cancelled' : 'failed', next };
  const code = params.get('code');
  if (!code) return { ok: false, reason: 'failed', next };

  const { id, secret } = client();
  let idToken: unknown;
  try {
    const response = await fetchToken(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: googleRedirectUri(), grant_type: 'authorization_code', code_verifier: pending.verifier }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(`[google] the token endpoint answered ${response.status}`);
      return { ok: false, reason: 'failed', next };
    }
    idToken = ((await response.json()) as { id_token?: unknown }).id_token;
  } catch (err) {
    console.warn('[google] the token endpoint could not be reached:', err instanceof Error ? err.message : err);
    return { ok: false, reason: 'failed', next };
  }
  const check = checkGoogleClaims(claimsOf(idToken), { clientId: id, nonce: pending.nonce, now: new Date() });
  if (!check.ok) return { ok: false, reason: check.reason === 'unverified' ? 'unverified' : 'failed', next };
  return { ok: true, identity: check.identity, next };
}
