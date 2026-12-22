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
 * The folder is named <time>.unfinished until everything is in it, so one that stopped halfway is
 * never taken for a backup; it is removed at once, or by the next backup when the server went off.
 * A stored file that the backup before already has is shared with it (a hard link), so a month of
 * backups takes little more room than one. With too little room left for the database to go on
 * working beside it, no backup is made.
 *
 * The folder holds every shop's personal data: keep it encrypted, away from the server, and only
 * as long as the retention rule says (RETENTION.backupDays): once the new backup is made, the
 * older ones in the same folder past that age are removed. Copies kept elsewhere: docs/operations.md.
 */
import 'dotenv/config';
import { link, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { GB } from '@/domain/health';
import { expiredBackups, RETENTION } from '@/domain/retention';
import { listStoredFiles, readStoredFile } from './files';
import { majorOf, pgEnv, pgTool, run, safeKey, sha256, sha256File, type FileEntry, type Manifest } from './pg-tools';

/** pg-boss's schema: jobs carry only ids, and a restore queues the waiting messages again. */
const QUEUE_SCHEMA = 'pgboss';

const UNFINISHED = '.unfinished';
/** Room left beside a backup: a full disk stops the database. */
const KEEP_FREE = 2 * GB;
const DAY_MS = 86_400_000;

interface Backup {
  dir: string;
  createdAt: Date;
  manifest: Partial<Manifest>;
}

/** When a folder that a backup named was begun, whether it was finished or not; null for any other name. */
function begunAt(name: string): Date | null {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z(?:\.unfinished)?$/.exec(name);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}

/** The other backups in this folder, and what ones that stopped halfway more than a day ago left there. */
async function lookIn(parent: string, now: Date): Promise<{ backups: Backup[]; leftovers: string[] }> {
  const backups: Backup[] = [];
  const leftovers: string[] = [];
  for (const entry of await readdir(parent, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(parent, entry.name);
    const manifest = entry.name.endsWith(UNFINISHED)
      ? null
      : await readFile(path.join(dir, 'manifest.json'), 'utf8')
          .then((text) => JSON.parse(text) as Partial<Manifest>)
          .catch(() => null);
    const createdAt = new Date(String(manifest?.createdAt));
    if (manifest?.khaytBackup === 1 && !Number.isNaN(createdAt.getTime())) {
      backups.push({ dir, createdAt, manifest });
      continue;
    }
    // Anything else that isn't named as a backup is left alone.
    const begun = manifest ? null : begunAt(entry.name);
    if (begun && now.getTime() - begun.getTime() > DAY_MS) leftovers.push(dir);
  }
  return { backups, leftovers };
}

/** The stored files of a backup, by their key; none when it has no list. */
async function filesOf(backup: Backup | undefined): Promise<Map<string, FileEntry>> {
  if (!backup) return new Map();
  try {
    return new Map((JSON.parse(await readFile(path.join(backup.dir, 'files.json'), 'utf8')) as FileEntry[]).map((f) => [f.key, f]));
  } catch {
    return new Map();
  }
}

/** Shares a file with the backup before, when its copy there is still what it was; false when it must be written. */
async function shared(from: string, to: string, checksum: string): Promise<boolean> {
  try {
    if ((await sha256File(from)) !== checksum) return false;
    await link(from, to);
    return true;
  } catch {
    // Not there, or a disk that has no hard links.
    return false;
  }
}

const inGb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

/** Stops before anything is written when the backup would leave the database too little room. */
async function checkRoom(parent: string, ownerUrl: string, before: Backup | undefined, known: Map<string, FileEntry>): Promise<void> {
  const disk = await statfs(parent);
  const free = disk.bavail * disk.bsize;
  let database = before?.manifest.database?.bytes;
  if (!database) {
    const client = new pg.Client({ connectionString: ownerUrl });
    await client.connect();
    try {
      database = Number((await client.query<{ size: string }>('SELECT pg_database_size(current_database()) AS size')).rows[0]!.size);
    } finally {
      await client.end();
    }
  }
  const files = (await listStoredFiles()).filter((f) => !known.has(f.key)).reduce((sum, f) => sum + f.size, 0);
  const needed = Math.ceil(database * 1.2) + files;
  if (free - needed < KEEP_FREE) {
    throw new Error(
      `No backup made: ${parent} has ${inGb(free)} free, the backup needs about ${inGb(needed)}, and ${inGb(KEEP_FREE)} must stay free for the database. ` +
        'Free some space (docs/operations.md, "When the disk fills").',
    );
  }
}

/** For the console and the outside check (src/domain/health.ts). The backup before the update that brings the table can't note itself. */
async function noteBackup(ownerUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const there = await client.query<{ ok: boolean }>("SELECT to_regclass('public.system_beats') IS NOT NULL AS ok");
    if (there.rows[0]!.ok) await client.query("INSERT INTO system_beats (name, at) VALUES ('backup', now()) ON CONFLICT (name) DO UPDATE SET at = excluded.at");
  } finally {
    await client.end();
  }
}

async function main() {
  const ownerUrl = required('DATABASE_OWNER_URL');
  const started = new Date();
  const parent = path.resolve(process.argv[2] ?? 'backups');
  const finished = path.join(parent, started.toISOString().replace(/[:.]/g, '-'));
  await mkdir(parent, { recursive: true });

  const { backups, leftovers } = await lookIn(parent, started);
  for (const left of leftovers) await rm(left, { recursive: true, force: true });
  const before = backups.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const known = await filesOf(before);
  await checkRoom(parent, ownerUrl, before, known);

  const dir = `${finished}${UNFINISHED}`;
  await mkdir(dir);
  try {
    const { rows, index, skipped } = await fill(dir, ownerUrl, started, before, known);
    await rename(dir, finished);

    // Kept as long as the retention rule says: the older backups in this folder past it go, never this one.
    const expired = expiredBackups([...backups, { dir: finished, createdAt: started }], new Date());
    for (const old of expired) await rm(old.dir, { recursive: true, force: true });

    const total = Object.values(rows).reduce((sum, n) => sum + n, 0);
    console.log(`Backup made in ${finished}`);
    console.log(`  ${Object.keys(rows).length} tables, ${total} rows; ${index.length} files${skipped ? ` (${skipped} skipped)` : ''}.`);
    if (expired.length) console.log(`  Removed ${expired.length} older ${expired.length === 1 ? 'backup' : 'backups'}, past ${RETENTION.backupDays} days.`);
    if (leftovers.length) console.log(`  Removed what ${leftovers.length} unfinished ${leftovers.length === 1 ? 'backup' : 'backups'} left.`);
    console.log('  It holds personal data: keep it encrypted and away from this server (docs/operations.md).');
    await noteBackup(ownerUrl);
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
}

/** Puts everything of the backup in its folder: the database, the files, and what they should be. */
async function fill(dir: string, ownerUrl: string, started: Date, before: Backup | undefined, known: Map<string, FileEntry>) {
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
    const inside = path.join('files', ...key.split('/'));
    const target = path.join(dir, inside);
    const checksum = sha256(file.body);
    await mkdir(path.dirname(target), { recursive: true });
    const same = before && known.get(key)?.sha256 === checksum && (await shared(path.join(before.dir, inside), target, checksum));
    if (!same) await writeFile(target, file.body);
    index.push({ key, bytes: file.body.length, contentType: file.contentType, sha256: checksum });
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
  return { rows, index, skipped };
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
