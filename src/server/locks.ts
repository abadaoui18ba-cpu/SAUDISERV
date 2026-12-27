import 'server-only';
import type { TenantDb } from './tenant';

/** Holds the order's row until the transaction ends, so two people can't change it at once. */
export async function lockOrder(tx: TenantDb, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
}

/** Holds the design's row until the transaction ends, so two people can't change it at once. */
export async function lockDesign(tx: TenantDb, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM designs WHERE id = ${id}::uuid FOR UPDATE`;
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
  /** One request for an emailed code at a time per network address (before the account's lock: always in that order) */
  emailCodeAddress: 7,
  /** One code emailed, or typed, at a time per account */
  emailCodeAccount: 8,
  /** One request for a link to choose a password at a time per network address (before the address asked for) */
  resetEmailAddress: 9,
  /** One request for a link at a time per email address asked for */
  resetEmail: 10,
  /** One send of a form at a time per key (before anything else a service locks) */
  send: 11,
  /** One payment or plan change at a time per transfer reference (after the shop's plan and row) */
  transferReference: 12,
} as const;
