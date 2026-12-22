import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { LOCK } from './locks';
import { withTenant, type TenantDb } from './tenant';

/**
 * Saved once (decision 347). When the connection drops, the form can't tell whether the server saved
 * it: the counter presses the button again, and the shop had two orders, or the customer paid twice.
 * Every send of a form carries a key that stays the same until an answer comes (useServerAction);
 * the service keeps its answer under that key, in the transaction that saves the work, and gives it
 * back when the same send comes again.
 */

/** One send of a form (FormReader.send): its key, and a keyed hash of what the form held. */
export interface Send {
  key: string;
  print: string;
}

/** The first send was saved, and the form changed before it was sent again: nothing more is saved, and `saved` says what was. */
export interface SavedBefore<Saved> {
  ok: false;
  reason: 'savedBefore';
  saved: Saved;
}

type Answer = { ok: boolean };
type SavedOf<R> = Extract<R, { ok: true }>;

/**
 * Runs `work` unless this send was saved already. `kind` says what is saved, and about what
 * ("payment:<the order's id>"). The answer of work that saved something is kept as JSON, so it holds
 * ids, numbers and amounts only: no name, number or private link. A form the browser posted by
 * itself has no key (send is null) and is saved as it comes.
 */
export async function once<R extends Answer>(tx: TenantDb, send: Send | null, kind: string, work: () => Promise<R>): Promise<R | SavedBefore<SavedOf<R>>> {
  if (!send) return work();
  // The first send may still be at work: the second waits for it here.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.send}::int, hashtext(${send.key}))`;
  const before = await tx.savedSend.findFirst({ where: { kind, key: send.key }, select: { print: true, result: true } });
  if (before) {
    const saved = before.result as unknown as SavedOf<R>;
    return before.print === send.print ? saved : { ok: false, reason: 'savedBefore', saved };
  }
  const result = await work();
  if (result.ok) await tx.savedSend.create({ data: { kind, key: send.key, print: send.print, result: result as unknown as Prisma.InputJsonValue } });
  return result;
}

/** withTenant(), for work that is saved once per send of its form. */
export function saveOnce<R extends Answer>(
  tenantId: string,
  send: Send | null,
  kind: string,
  work: (tx: TenantDb) => Promise<R>,
): Promise<R | SavedBefore<SavedOf<R>>> {
  return withTenant(tenantId, (tx) => once(tx, send, kind, () => work(tx)));
}

/** How long a saved send is kept: a form left open is sent again within minutes, or a day at most. */
export const SAVED_SEND_DAYS = 7;

/** Deletes the shop's old saved sends (every night, with the retention rule). */
export async function forgetOldSends(tx: TenantDb, now: Date): Promise<void> {
  await tx.savedSend.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - SAVED_SEND_DAYS * 86_400_000) } } });
}
