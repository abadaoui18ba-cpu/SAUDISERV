import { createHmac } from 'node:crypto';

/**
 * How a worker's PIN is kept: a keyed hash (HMAC-SHA-256 with AUTH_SECRET) bound to the person,
 * so neither a copy of the database nor a PIN shared by two workers tells anything. Without the
 * server-only guard of crypto.ts, so that the demo seed (prisma/seed) can give its workers a PIN.
 */
export function pinHash(secret: string, staffId: string, pin: string): string {
  return createHmac('sha256', secret).update(`pin\u0000${staffId}:${pin}`).digest('base64url');
}
