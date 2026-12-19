import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { env } from './env';

const globalForDb = globalThis as typeof globalThis & { __khaytDb?: PrismaClient };

/**
 * The raw database client, connected as the restricted app role.
 * Only src/server uses it directly: tenant data goes through withTenant() (./tenant.ts), the
 * global tables (accounts, sessions, sign-in codes, the development outbox) through their own
 * modules, and an approval link is found by its token in ./links.ts.
 */
export function db(): PrismaClient {
  globalForDb.__khaytDb ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: env().DATABASE_URL }),
  });
  return globalForDb.__khaytDb;
}
