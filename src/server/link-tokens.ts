import 'server-only';
import { createHash, createHmac } from 'node:crypto';
import { env } from './env';

/**
 * The tokens in the customer's private links (rule 11): the order's status and receipt (/r), the
 * design's approval (/l) and the link that stops offers (/o); and in a worker's to their own page (/w).
 *
 * A token is made from the link's id with a key that comes from AUTH_SECRET, so it can't be
 * guessed, and it can be made again: a message waiting in the queue doesn't keep its link, the
 * sender makes it when the message goes. The database keeps only each token's SHA-256, so the
 * database alone opens no link. A new AUTH_SECRET stops every link made before. Links made before
 * customer messages (M3, M6) have random tokens of the same shape and keep working: a link is
 * found by its hash, however its token was made.
 */
export type LinkKind = 'order' | 'design' | 'optOut' | 'worker';

/** 32 bytes in base64url: the shape of every link token. */
export const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const PATHS: Record<LinkKind, string> = { order: '/r/', design: '/l/', optOut: '/o/', worker: '/w/' };

function linkKey(): Buffer {
  return createHmac('sha256', env().AUTH_SECRET).update('khayt customer links v1').digest();
}

/** The token of the link with this id. */
export function linkToken(kind: LinkKind, id: string): string {
  return createHmac('sha256', linkKey()).update(`${kind}:${id}`).digest('base64url');
}

/** How a link's token is kept and found: its SHA-256, in hex. */
export function linkHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The hash to store for the link with this id. */
export const linkHashFor = (kind: LinkKind, id: string) => linkHash(linkToken(kind, id));

/** The address the customer opens. */
export function linkUrl(kind: LinkKind, token: string): string {
  return new URL(PATHS[kind] + token, env().APP_URL).toString();
}
