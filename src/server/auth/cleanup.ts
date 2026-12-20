import 'server-only';
import { db } from '../db';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes what sign-in no longer needs: codes older than a day (the limits look back one
 * hour), password tries and new-account counts older than a day (the limits look back a day at
 * most, decision 262), sessions past their end, and development outbox messages older than a
 * week. Run every night by the worker.
 */
export async function deleteExpiredAuthData(now: Date = new Date()) {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const [codes, attempts, sessions, outbox] = await db().$transaction([
    db().signInCode.deleteMany({ where: { createdAt: { lt: dayAgo } } }),
    db().authAttempt.deleteMany({ where: { createdAt: { lt: dayAgo } } }),
    db().session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db().devOutboxMessage.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 7 * DAY_MS) } } }),
  ]);
  return { codes: codes.count, attempts: attempts.count, sessions: sessions.count, outbox: outbox.count };
}
