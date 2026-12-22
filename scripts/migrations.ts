/**
 * Runs before the migrations (`pnpm db:migrate`). A migration that was cut off halfway (the server
 * went off, the connection dropped) left nothing in the database: PostgreSQL runs each file as one
 * transaction and undid it (tests/static/migrations.test.ts keeps it so). Prisma still refuses to go
 * on until someone says that it was undone (its error P3009), so this says it, and the migration
 * runs again from its start. One that fails by itself stops there again, with its own error.
 */
import 'dotenv/config';
import pg from 'pg';
import { run } from './pg-tools';

async function cutOff(ownerUrl: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const there = await client.query<{ ok: boolean }>("SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS ok");
    if (!there.rows[0]!.ok) return [];
    const found = await client.query<{ name: string }>(
      'SELECT DISTINCT migration_name AS name FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL ORDER BY 1',
    );
    return found.rows.map((r) => r.name);
  } finally {
    await client.end();
  }
}

async function main() {
  const ownerUrl = process.env.DATABASE_OWNER_URL;
  if (!ownerUrl) throw new Error('DATABASE_OWNER_URL is not set. Copy .env.example to .env and fill it in.');
  for (const name of await cutOff(ownerUrl)) {
    console.log(`The migration ${name} didn't finish last time, and the database undid it: running it again.`);
    await run('pnpm', ['exec', 'prisma', 'migrate', 'resolve', '--rolled-back', name], process.env);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
