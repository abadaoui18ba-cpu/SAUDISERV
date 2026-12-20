/**
 * Backs up the database and the stored files into a new folder: `pnpm backup [folder]` (default
 * "backups"), which makes <folder>/<time>/ with
 *
 *   database.dump  every table of the app (pg_dump's own format), without the job queue
 *   files/         every stored file (logos, signatures, design pictures), files.json lists them
 *   manifest.json  when, which migration, each table's row count and the files' checksums
 *
 * The rows are counted in the same snapshot pg_dump reads, so a restore can check it got them all
 * (scripts/restore.ts). It connects as the database owner (DATABASE_OWNER_URL), which must read
 * every shop's rows: a superuser, or a role with BYPASSRLS, since row-level security is forced.
 *
 * The folder holds every shop's personal data: keep it encrypted, away from the server, and only
 * as long as the retention rule says (RETENTION.backupDays): once the new backup is made, the
 * older ones in the same folder past that age are removed. Copies kept elsewhere: docs/operations.md.
 */
import 'dotenv/config';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { expiredBackups, RETENTION } from '@/domain/retention';
import { listStoredFiles, readStoredFile } from './files';
import { majorOf, pgEnv, pgTool, run, safeKey, sha256, sha256File, type FileEntry, type Manifest } from './pg-tools';

/** pg-boss's schema: jobs carry only ids, and a restore queues the waiting messages again. */
const QUEUE_SCHEMA = 'pgboss';

/** The other backups in this folder (those with a backup's manifest) and when each was made. */
async function otherBackups(parent: string, except: string): Promise<{ dir: string; createdAt: Date }[]> {
  const found: { dir: string; createdAt: Date }[] = [];
  for (const entry of await readdir(parent, { withFileTypes: true })) {
    const dir = path.join(parent, entry.name);
    if (!entry.isDirectory() || dir === except) continue;
    try {
      const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8')) as Partial<Manifest>;
      const createdAt = new Date(String(manifest.createdAt));
      if (manifest.khaytBackup === 1 && !Number.isNaN(createdAt.getTime())) found.push({ dir, createdAt });
    } catch {
      // Not a backup: left alone.
    }
  }
  return found;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

async function main() {
  const ownerUrl = required('DATABASE_OWNER_URL');
  const started = new Date();
  const dir = path.resolve(process.argv[2] ?? 'backups', started.toISOString().replace(/[:.]/g, '-'));
  await mkdir(dir, { recursive: true });
  const dumpFile = path.join(dir, 'database.dump');

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  let postgres: string;
  let lastMigration: string | null;
  const rows: Record<string, number> = {};
  try {
    postgres = (await client.query<{ server_version: string }>('SHOW server_version')).rows[0]!.server_version;
    const pgDump = await pgTool('pg_dump', majorOf((await client.query<{ server_version_num: string }>('SHOW server_version_num')).rows[0]!.server_version_num));
    // One snapshot for the counts and for pg_dump, which takes it over while this transaction stays open.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    // Fail rather than count only the rows row-level security lets through.
    await client.query('SET LOCAL row_security = off');
    const snapshot = (await client.query<{ id: string }>('SELECT pg_export_snapshot() AS id')).rows[0]!.id;
    const tables = await client.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
    try {
      for (const { tablename } of tables.rows) {
        const counted = await client.query<{ n: string }>(`SELECT count(*) AS n FROM public.${client.escapeIdentifier(tablename)}`);
        rows[tablename] = Number(counted.rows[0]!.n);
      }
    } catch (err) {
      if (/row-level security/i.test(String(err))) {
        throw new Error('The backup needs a database role that reads every shop: a superuser, or a role with BYPASSRLS. DATABASE_OWNER_URL names one that row-level security limits.');
      }
      throw err;
    }
    const migration = await client.query<{ migration_name: string }>(
      'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1',
    );
    lastMigration = migration.rows[0]?.migration_name ?? null;
    await run(pgDump, ['--format=custom', `--exclude-schema=${QUEUE_SCHEMA}`, '--no-owner', '--no-privileges', `--snapshot=${snapshot}`, `--file=${dumpFile}`], pgEnv(ownerUrl));
    await client.query('COMMIT');
  } finally {
    await client.end();
  }

  // The files after the database: one added meanwhile is extra, one deleted meanwhile is left out.
  const index: FileEntry[] = [];
  let skipped = 0;
  for (const { key } of await listStoredFiles()) {
    if (!safeKey(key)) {
      console.warn(`Skipped a stored file with an unexpected name: ${JSON.stringify(key)}`);
      skipped += 1;
      continue;
    }
    const file = await readStoredFile(key);
    if (!file) {
      skipped += 1;
      continue;
    }
    const target = path.join(dir, 'files', ...key.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.body);
    index.push({ key, bytes: file.body.length, contentType: file.contentType, sha256: sha256(file.body) });
  }
  await writeFile(path.join(dir, 'files.json'), `${JSON.stringify(index, null, 2)}\n`);

  const manifest: Manifest = {
    khaytBackup: 1,
    createdAt: started.toISOString(),
    postgres,
    lastMigration,
    database: { file: 'database.dump', bytes: (await stat(dumpFile)).size, sha256: await sha256File(dumpFile), rows },
    files: { index: 'files.json', count: index.length, bytes: index.reduce((sum, f) => sum + f.bytes, 0), skipped },
  };
  await writeFile(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  // Kept as long as the retention rule says: the older backups in this folder past it go, never this one.
  const expired = expiredBackups([...(await otherBackups(path.dirname(dir), dir)), { dir, createdAt: started }], new Date());
  for (const old of expired) await rm(old.dir, { recursive: true, force: true });

  const total = Object.values(rows).reduce((sum, n) => sum + n, 0);
  console.log(`Backup made in ${dir}`);
  console.log(`  ${Object.keys(rows).length} tables, ${total} rows; ${index.length} files${skipped ? ` (${skipped} skipped)` : ''}.`);
  if (expired.length) console.log(`  Removed ${expired.length} older ${expired.length === 1 ? 'backup' : 'backups'}, past ${RETENTION.backupDays} days.`);
  console.log('  It holds personal data: keep it encrypted and away from this server (docs/operations.md).');
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
