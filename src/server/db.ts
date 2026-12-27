import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { env } from './env';

const globalForDb = globalThis as typeof globalThis & { __khaytDb?: PrismaClient };

/** Connections one process keeps at most: Postgres allows 100 in all, for the app, the worker and Khayt's own tools. */
const POOL_SIZE = 25;
/**
 * How long a request waits for a free connection when every one is busy: a rush makes pages slower,
 * not refused (measured: 100 people clicking at once, none refused, where 2 seconds refused one in nine).
 */
export const MAX_WAIT_MS = 15_000;

/**
 * The raw database client, connected as the restricted app role.
 * Only src/server uses it directly: tenant data goes through withTenant() (./tenant.ts), the
 * global tables (accounts, sessions, sign-in codes, the development outbox) through their own
 * modules, and an approval link is found by its token in ./links.ts.
 */
export function db(): PrismaClient {
  globalForDb.__khaytDb ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: env().DATABASE_URL, max: POOL_SIZE }),
    transactionOptions: { maxWait: MAX_WAIT_MS },
  });
  return globalForDb.__khaytDb;
}
