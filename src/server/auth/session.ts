import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { confirmPath, mustConfirmEmail } from '@/domain/email';
import { isLocale, isTheme, type Locale, type Theme } from '@/i18n/config';
import { db } from '../db';
import { emailsOn } from '../email';
import { secureCookies } from '../env';
import { isUuid } from '../ids';
import { newToken, tokenHash } from './crypto';

/** The session cookie: a random token; the database keeps only its hash. */
export const SESSION_COOKIE = 'khayt_session';
/** While signing in: the id of the code that was sent. */
export const SIGN_IN_COOKIE = 'khayt_sign_in';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session ends after 30 days without use... */
const IDLE_DAYS = 30;
/** ...and 90 days after sign-in at the latest. */
const MAX_DAYS = 90;

export interface CurrentSession {
  id: string;
  userId: string;
  /** E.164, proven by a code; none for an account made with an email address */
  mobile: string | null;
  /** Lowercase; none for an account made with a mobile number */
  email: string | null;
  /** When this browser signed in */
  signedInAt: Date;
  activeTenantId: string | null;
  locale: Locale | null;
  theme: Theme | null;
}

function cookieOptions(maxAgeSeconds: number) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: secureCookies(), path: '/', maxAge: maxAgeSeconds };
}

/**
 * Starts a session for a verified account, in place of this browser's session if it had one.
 * Call from a server action or a route handler.
 */
export async function startSession(input: { userId: string; userAgent: string | null; activeTenantId?: string | null }): Promise<void> {
  const jar = await cookies();
  const previous = jar.get(SESSION_COOKIE)?.value;
  if (previous) await db().session.deleteMany({ where: { tokenHash: tokenHash(previous) } });
  const token = newToken();
  await db().session.create({
    data: {
      userId: input.userId,
      tokenHash: tokenHash(token),
      activeTenantId: input.activeTenantId ?? null,
      expiresAt: new Date(Date.now() + IDLE_DAYS * DAY_MS),
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    },
  });
  jar.set(SESSION_COOKIE, token, cookieOptions(MAX_DAYS * 24 * 60 * 60));
  jar.delete(SIGN_IN_COOKIE);
}

interface LoadedSession {
  session: CurrentSession;
  /** The account must confirm its email address before anything else (decision 267). */
  mustConfirm: boolean;
}

/** The session the cookie names, if it is live, with whether its account must confirm its address. Extends it once a day while in use. */
const loadSession = cache(async (): Promise<LoadedSession | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await db().session.findUnique({
    where: { tokenHash: tokenHash(token) },
    select: {
      id: true,
      userId: true,
      activeTenantId: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
      user: { select: { mobile: true, email: true, emailVerifiedAt: true, locale: true, theme: true } },
    },
  });
  const now = Date.now();
  if (!row || row.expiresAt.getTime() <= now) return null;

  if (now - row.lastSeenAt.getTime() > DAY_MS) {
    const latest = row.createdAt.getTime() + MAX_DAYS * DAY_MS;
    await db().session.update({
      where: { id: row.id },
      data: { lastSeenAt: new Date(now), expiresAt: new Date(Math.min(now + IDLE_DAYS * DAY_MS, latest)) },
    });
  }
  return {
    session: {
      id: row.id,
      userId: row.userId,
      mobile: row.user.mobile,
      email: row.user.email,
      signedInAt: row.createdAt,
      activeTenantId: row.activeTenantId,
      locale: isLocale(row.user.locale) ? row.user.locale : null,
      theme: isTheme(row.user.theme) ? row.user.theme : null,
    },
    mustConfirm: mustConfirmEmail(row.user, emailsOn()),
  };
});

/**
 * The session of this request, if the cookie names a live one whose account may use Khayt. One
 * whose account must confirm its email address first counts as signed out here (decision 267):
 * only /confirm and its actions see it, through sessionToConfirm().
 */
export const currentSession = cache(async (): Promise<CurrentSession | null> => {
  const loaded = await loadSession();
  return loaded && !loaded.mustConfirm ? loaded.session : null;
});

/** The session of this request when its account must confirm its email address before anything else. */
export const sessionToConfirm = cache(async (): Promise<(CurrentSession & { email: string }) | null> => {
  const loaded = await loadSession();
  const email = loaded?.session.email;
  return loaded?.mustConfirm && email ? { ...loaded.session, email } : null;
});

/** Sends a session whose account must confirm its address to /confirm, keeping the invitation page it was going to. */
export async function confirmFirst(next?: unknown): Promise<void> {
  if (await sessionToConfirm()) redirect(confirmPath(next));
}

/** Chooses the shop this browser works in (after checking the person belongs to it). */
export async function setActiveShop(sessionId: string, tenantId: string | null): Promise<void> {
  await db().session.update({ where: { id: sessionId }, data: { activeTenantId: tenantId } });
}

/** How many other browsers and devices this account is signed in on, now. */
export async function otherSessionCount(session: Pick<CurrentSession, 'id' | 'userId'>): Promise<number> {
  return db().session.count({ where: { userId: session.userId, id: { not: session.id }, expiresAt: { gt: new Date() } } });
}

/** Signs the account out everywhere but this browser, for a lost or shared phone. Returns how many. */
export async function endOtherSessions(session: Pick<CurrentSession, 'id' | 'userId'>): Promise<number> {
  return (await db().session.deleteMany({ where: { userId: session.userId, id: { not: session.id } } })).count;
}

/** Signs this browser out. Call from a server action. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db().session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  jar.delete(SESSION_COOKIE);
}

/** Remembers which code was sent, between the number page and the code page. */
export async function rememberSentCode(codeId: string): Promise<void> {
  (await cookies()).set(SIGN_IN_COOKIE, codeId, cookieOptions(15 * 60));
}

export async function sentCodeId(): Promise<string | null> {
  const value = (await cookies()).get(SIGN_IN_COOKIE)?.value;
  return isUuid(value) ? value : null;
}

/** Saves the person's language and theme on their account, so other devices follow. */
export async function savePreferences(userId: string, prefs: { locale?: Locale; theme?: Theme | null }): Promise<void> {
  await db().user.update({ where: { id: userId }, data: prefs });
}
