import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * PostgreSQL runs a migration's file as one transaction, so one that is cut off leaves nothing
 * behind, and `pnpm db:migrate` can run it again by itself (scripts/migrations.ts). A file that
 * ends the transaction itself, or holds what can't run inside one, would break that.
 */
const DIR = path.resolve(__dirname, '../../prisma/migrations');
const ENDS_IT = /\b(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION|CONCURRENTLY|VACUUM|ALTER\s+SYSTEM|CREATE\s+DATABASE|DROP\s+DATABASE)\b/i;

const statements = (sql: string) =>
  sql
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '') // the bodies of functions, which have a BEGIN of their own
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/--[^\n]*/g, '');

describe('migrations', () => {
  const names = readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

  it.each(names)('%s runs as one transaction', (name) => {
    expect(ENDS_IT.exec(statements(readFileSync(path.join(DIR, name, 'migration.sql'), 'utf8')))?.[0]).toBeUndefined();
  });

  it('would notice one that doesn’t', () => {
    expect(ENDS_IT.test(statements('CREATE INDEX CONCURRENTLY "a" ON "b" ("c");'))).toBe(true);
    expect(ENDS_IT.test(statements("CREATE FUNCTION f() RETURNS int LANGUAGE plpgsql AS $$ BEGIN RETURN 1; END $$; -- begin\nSELECT 'commit';"))).toBe(false);
  });
});
