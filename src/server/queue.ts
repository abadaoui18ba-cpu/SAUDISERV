import 'server-only';
import { PgBoss } from 'pg-boss';
import { env } from './env';

/**
 * The job queue lives in its own schema. `pnpm db:setup` creates it, owned by the app's
 * database role, so pg-boss can install and upgrade its own tables there while the role still
 * has no right to create schemas in the database.
 */
export const QUEUE_SCHEMA = 'pgboss';

/**
 * A pg-boss client on the app's database role. Job data carries ids (shop, order), never
 * personal data: a job handler loads what it needs inside withTenant().
 */
export function createQueue(): PgBoss {
  return new PgBoss({
    connectionString: env().DATABASE_URL,
    schema: QUEUE_SCHEMA,
    createSchema: false,
  });
}
