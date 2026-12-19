import 'server-only';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

/** A random secret for a cookie: 256 bits. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** How a token is stored: its SHA-256, so the database alone can't sign anyone in. */
export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/** A keyed hash (HMAC-SHA-256 with AUTH_SECRET), for short values such as codes and addresses. */
export function keyedHash(purpose: string, value: string): string {
  return createHmac('sha256', env().AUTH_SECRET).update(`${purpose}\u0000${value}`).digest('base64url');
}

/** A random numeric code of the given length, leading zeros kept. */
export function newNumericCode(length: number): string {
  return String(randomInt(0, 10 ** length)).padStart(length, '0');
}

/** Compares two hashes in constant time. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
