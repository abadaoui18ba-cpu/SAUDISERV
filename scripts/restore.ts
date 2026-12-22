/**
 * Restores a backup made by scripts/backup.ts: `pnpm restore <backup folder>`.
 *
 * Into a new, empty database only, the one DATABASE_OWNER_URL and DATABASE_URL name: make it, point
 * .env at it, restore, check, then start the app and the worker on it (docs/operations.md). It
 *
 *   1. checks the database file is the one the backup made (its checksum),
 *   2. loads it with pg_restore, as the owner,
 *   3. counts every table's rows and compares them with the backup's counts,
 *   4. brings the tables to this version of Khayt, for a backup made before an update, and gives the
 *      app's role its grants again (`pnpm db:migrate`),
 *   5. puts every file back in the bucket the .env names, checking each one,
 *   6. queues again the messages still waiting to go (the backup holds no queue).
 *
 * Run with the react-server condition (package.json) to load the app's sending module.
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { requeueWaitingMessages } from '@/server/sending';
import { stopJobQueue } from '@/server/queue';
import { writeStoredFile } from './files';
import { databaseOf, majorOf, pgEnv, pgTool, run, safeKey, sha256, sha256File, type FileEntry, type Manifest } from './pg-tools';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

async function serverMajor(ownerUrl: string): Promise<number> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    return majorOf((await client.query<{ server_version_num: string }>('SHOW server_version_num')).rows[0]!.server_version_num);
  } finally {
    await client.end();
  }
}

async function tableRows(ownerUrl: string): Promise<{ tables: number; rows: Record<string, number> }> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await client.query('SET LOCAL row_security = off');
    const tables = await client.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
    const rows: Record<string, number> = {};
    for (const { tablename } of tables.rows) {
      rows[tablename] = Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM public.${client.escapeIdentifier(tablename)}`)).rows[0]!.n);
    }
    await client.query('COMMIT');
    return { tables: tables.rows.length, rows };
  } finally {
    await client.end();
  }
}

async function main() {
  const folder = process.argv[2];
  if (!folder) throw new Error('Name the backup folder: pnpm restore backups/<time>');
  const dir = path.resolve(folder);
  const ownerUrl = required('DATABASE_OWNER_URL');
  required('DATABASE_URL');
  const database = databaseOf(ownerUrl);
  if (databaseOf(process.env.DATABASE_URL!) !== database) throw new Error('DATABASE_URL and DATABASE_OWNER_URL must name the same database.');

  const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8')) as Manifest;
  if (manifest.khaytBackup !== 1) throw new Error(`${dir} is not a Khayt backup (manifest.json).`);
  const dumpFile = path.join(dir, manifest.database.file);
  if ((await sha256File(dumpFile)) !== manifest.database.sha256) throw new Error('database.dump is not the file the backup made: its checksum differs.');

  // 1. Only into a new database: never over one in use.
  const before = await tableRows(ownerUrl);
  if (before.tables > 0) {
    throw new Error(`The database "${database}" already has ${before.tables} tables. Restore into a new, empty database, then point the app at it (docs/operations.md).`);
  }

  // 2. The tables, their rows, row-level security and its policies, owned by the owner, with the
  // server's own pg_restore, into a server as new as the backup's or newer.
  const major = await serverMajor(ownerUrl);
  const from = Number.parseInt(manifest.postgres, 10);
  if (major < from) throw new Error(`The backup is of PostgreSQL ${from}, and "${database}" is on PostgreSQL ${major}: restore it into PostgreSQL ${from} or newer.`);
  const pgRestore = await pgTool('pg_restore', major);
  console.log(`Restoring the backup of ${manifest.createdAt} into "${database}"…`);
  await run(pgRestore, ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', `--dbname=${database}`, dumpFile], pgEnv(ownerUrl));

  // 3. Every row back.
  const after = await tableRows(ownerUrl);
  const names = [...new Set([...Object.keys(manifest.database.rows), ...Object.keys(after.rows)])].sort();
  const differ = names.filter((t) => manifest.database.rows[t] !== after.rows[t]);
  if (differ.length) {
    throw new Error(`Restored, but the row counts differ from the backup's: ${differ.map((t) => `${t} ${after.rows[t] ?? 'missing'} (backup ${manifest.database.rows[t] ?? 'none'})`).join(', ')}.`);
  }

  // 4. What this version changed in the database since the backup, if it is older; then the app's
  // role, its grants and what it may never do (the backup keeps no privileges).
  await run('pnpm', ['-s', 'db:migrate'], process.env);

  // 5. The stored files, each checked against the backup's list.
  const index = JSON.parse(await readFile(path.join(dir, manifest.files.index), 'utf8')) as FileEntry[];
  for (const f of index) {
    if (!safeKey(f.key)) throw new Error(`files.json names an unexpected file: ${JSON.stringify(f.key)}`);
    const body = await readFile(path.join(dir, 'files', ...f.key.split('/')));
    if (sha256(body) !== f.sha256) throw new Error(`The file ${f.key} differs from the one the backup made.`);
    await writeStoredFile(f.key, body, f.contentType);
  }

  // 6. The queue's jobs aren't in the backup; the messages waiting to go are.
  const queued = await requeueWaitingMessages();
  await stopJobQueue();

  const total = Object.values(after.rows).reduce((sum, n) => sum + n, 0);
  console.log(`Restored ${after.tables} tables and ${total} rows, every count as in the backup; ${index.length} files; ${queued} waiting messages queued again.`);
  console.log('To use it, start the app and the worker on this database (docs/operations.md, "Restoring").');
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
