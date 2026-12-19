import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { env } from './env';

const globalForDb = globalThis as typeof globalThis & { __khaytDb?: PrismaClient };

/**
 * The raw database client, connected as the restricted app role.
 * Only src/server uses it directly: tenant data goes through withTenant() (./tenant.ts),
 * and the global tables (accounts, sessions, link tokens, devices) through their own modules.
 */
export function db(): PrismaClient {
  globalForDb.__khaytDb ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: env().DATABASE_URL }),
  });
  return globalForDb.__khaytDb;
}
