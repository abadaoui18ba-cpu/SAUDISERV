'use server';

import { cookies, headers } from 'next/headers';
import { mayRecord, NO_VISITS_COOKIE, NO_VISITS_COOKIE_SECONDS, NO_VISITS_VALUE, VISITOR_COOKIE, VISITOR_COOKIE_SECONDS } from '@/domain/tracking';
import { secureCookies } from '@/server/env';
import { isUuid, uuidv7 } from '@/server/ids';
import { forgetVisitor } from '@/server/tracking';

const cookie = (maxAge: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: secureCookies(), path: '/', maxAge });

/** The privacy notice's choice: stop recording this browser's visits, and delete what was recorded on it. */
export async function stopVisitsAction(): Promise<void> {
  const jar = await cookies();
  const visitor = jar.get(VISITOR_COOKIE)?.value;
  if (isUuid(visitor)) await forgetVisitor(visitor);
  jar.delete(VISITOR_COOKIE);
  jar.set(NO_VISITS_COOKIE, NO_VISITS_VALUE, cookie(NO_VISITS_COOKIE_SECONDS));
}

/** Record this browser's visits again, under a new random id, unless it asks sites not to follow it. */
export async function resumeVisitsAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(NO_VISITS_COOKIE);
  if (mayRecord(await headers(), false) && !isUuid(jar.get(VISITOR_COOKIE)?.value)) jar.set(VISITOR_COOKIE, uuidv7(), cookie(VISITOR_COOKIE_SECONDS));
}
