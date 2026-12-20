import 'server-only';
import type { TenantDb } from './tenant';

/** Holds the order's row until the transaction ends, so two people can't change it at once. */
export async function lockOrder(tx: TenantDb, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
}

/**
 * Classes of the advisory locks taken with two keys (a class, then a hash of what is locked), so
 * locks of different kinds never share a key. Locks taken with one key (the hash of a name, as
 * for a shop's team or cash close) live in PostgreSQL's other key space.
 */
export const LOCK = {
  /** One sign-in request at a time per network address */
  signInAddress: 1,
  /** One sign-in request or code check at a time per mobile number */
  signInNumber: 2,
  /** One new shop at a time per person */
  signUp: 3,
  /** One new password account at a time across Khayt (its limits count them all) */
  newAccount: 4,
  /** One password try at a time per network address (before the address's lock: always in that order) */
  passwordAddress: 5,
  /** One password try, or change, at a time per email address */
  passwordEmail: 6,
} as const;
