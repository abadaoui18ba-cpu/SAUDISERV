/**
 * Backups end to end, as an operator runs them (scripts/backup.ts, scripts/restore.ts): a backup of
 * this database, restored into a new one, gives back every shop's rows, every stored file, the guards
 * (row-level security, the app role's limits) and the messages still waiting to go; and a restore
 * refuses a database in use or a backup that changed. A backup shares unchanged files with the one
 * before, and leaves nothing half-made.
 */
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '@/server/tenant';
import { readStoredFile, removeStoredFiles, writeStoredFile } from '../../scripts/files';
import type { FileEntry, Manifest } from '../../scripts/pg-tools';
import { asOwner, createShop, dropShops, pnpm, tenantTables, type TestShop } from './helpers';

/** The new databases the backups go into, on the same server. */
const RESTORED = `khayt_restore_${randomBytes(4).toString('hex')}`;
const FROM_OLDER = `${RESTORED}_older`;
const inDatabase = (name: string, url: string) => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
};
const restoredEnv = (name = RESTORED) => ({ DATABASE_URL: inDatabase(name, process.env.DATABASE_URL!), DATABASE_OWNER_URL: inDatabase(name, process.env.DATABASE_OWNER_URL!) });

let shop: TestShop;
let folder = '';
let backupDir = '';
const created: string[] = [];
const picture = { key: '', body: randomBytes(4096) };
let waiting: { id: string; sendAt: Date };

/** A connection to the restored database, as the owner or as the app's role. */
async function inRestored<T>(as: 'owner' | 'app', fn: (client: pg.Client) => Promise<T>, name = RESTORED): Promise<T> {
  const env = restoredEnv(name);
  const client = new pg.Client({ connectionString: as === 'owner' ? env.DATABASE_OWNER_URL : env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Each table's rows of one shop, as a count and a digest of the rows' text, read by the owner. */
async function shopRows(client: pg.Client, tenantId: string, tables: string[]): Promise<Record<string, string>> {
  await client.query('BEGIN READ ONLY');
  await client.query("SET LOCAL TimeZone = 'UTC'");
  const rows: Record<string, string> = {};
  for (const table of tables) {
    const res = await client.query<{ n: string; digest: string | null }>(
      `SELECT count(*) AS n, md5(string_agg(r::text, '|' ORDER BY r::text)) AS digest FROM public.${client.escapeIdentifier(table)} r WHERE ${table === 'tenants' ? 'id' : 'tenant_id'} = $1`,
      [tenantId],
    );
    rows[table] = `${res.rows[0]!.n} ${res.rows[0]!.digest ?? '-'}`;
  }
  await client.query('COMMIT');
  return rows;
}

/** The tables whose row-level security is enabled and forced, and every policy. */
async function guards(client: pg.Client) {
  const forced = await client.query<{ relname: string }>(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity ORDER BY 1`,
  );
  const policies = await client.query<{ p: string }>(
    "SELECT concat_ws(' ', tablename, policyname, cmd, roles::text, qual, with_check) AS p FROM pg_policies WHERE schemaname = 'public' ORDER BY 1",
  );
  return { forced: forced.rows.map((r) => r.relname), policies: policies.rows.map((r) => r.p) };
}

beforeAll(async () => {
  shop = await createShop('backup');
  // A design picture in the bucket, and a message due tomorrow, still waiting to go.
  picture.key = `shops/${shop.tenantId}/design-${randomBytes(8).toString('hex')}.png`;
  await writeStoredFile(picture.key, picture.body, 'image/png');
  waiting = await withTenant(shop.tenantId, (tx) =>
    tx.outboundMessage.create({
      data: {
        kind: 'ready',
        customerId: shop.customerId,
        orderId: shop.orderId,
        channel: 'sms',
        to: '+966500000000',
        language: 'ar',
        body: 'محل backup: طلبك جاهز.',
        sendAt: new Date(Date.now() + 86_400_000),
        createdById: shop.staffId,
      },
      select: { id: true, sendAt: true },
    }),
  );
  folder = await mkdtemp(path.join(os.tmpdir(), 'khayt-backup-'));
});

afterAll(async () => {
  for (const name of created) await asOwner((client) => client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`));
  if (folder) await rm(folder, { recursive: true, force: true });
  if (shop) await dropShops([shop.tenantId]);
});

describe('backup and restore', () => {
  it('restores into a new database every row, file and guard, and queues the waiting messages again', { timeout: 180_000 }, async () => {
    // Earlier backups in the same folder: one past the thirty days, one within them, and a folder that is no backup.
    const earlier = async (name: string, daysAgo: number) => {
      await mkdir(path.join(folder, name));
      const createdAt = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
      await writeFile(path.join(folder, name, 'manifest.json'), JSON.stringify({ khaytBackup: 1, createdAt }));
    };
    await earlier('expired', 31);
    await earlier('recent', 29);
    await mkdir(path.join(folder, 'notes'));
    await writeFile(path.join(folder, 'notes', 'manifest.json'), JSON.stringify({ createdAt: '2020-01-01T00:00:00Z' }));

    // The backup: one new folder with the database, the files and what they should be; the expired one goes.
    const backup = await pnpm(['backup', folder]);
    expect(backup.out).toContain('Backup made in');
    expect(backup.out).toContain('Removed 1 older backup, past 30 days.');
    expect(backup.code).toBe(0);
    const made = await readdir(folder);
    expect(made.filter((name) => !/^\d{4}-/.test(name)).sort()).toEqual(['notes', 'recent']);
    expect(made).toHaveLength(3);
    backupDir = path.join(folder, made.find((name) => /^\d{4}-/.test(name))!);
    const manifest = JSON.parse(await readFile(path.join(backupDir, 'manifest.json'), 'utf8')) as Manifest;
    const migrations = (await readdir('prisma/migrations')).filter((name) => /^\d{14}_/.test(name)).sort();
    expect(manifest).toMatchObject({ khaytBackup: 1, lastMigration: migrations.at(-1), files: { index: 'files.json', skipped: 0 } });
    expect(manifest.database.rows.tenants).toBeGreaterThanOrEqual(1);
    const files = JSON.parse(await readFile(path.join(backupDir, 'files.json'), 'utf8')) as FileEntry[];
    expect(files.find((f) => f.key === picture.key)).toMatchObject({ bytes: picture.body.length, contentType: 'image/png' });
    expect(manifest.files.count).toBe(files.length);

    // The console and the outside check read when it was made.
    const noted = await asOwner((client) => client.query<{ at: Date }>("SELECT at FROM system_beats WHERE name = 'backup'"));
    expect(noted.rows[0]!.at.getTime()).toBeGreaterThanOrEqual(new Date(manifest.createdAt).getTime());

    // The picture is lost after the backup; the restore puts it back.
    await removeStoredFiles({ keys: [picture.key] });
    expect(await readStoredFile(picture.key)).toBeNull();

    await asOwner((client) => client.query(`CREATE DATABASE ${RESTORED}`));
    created.push(RESTORED);
    const restore = await pnpm(['restore', backupDir], restoredEnv());
    expect(restore.out).toContain('every count as in the backup');
    expect(restore.code).toBe(0);
    expect(Number(/(\d+) waiting messages queued again/.exec(restore.out)?.[1])).toBeGreaterThanOrEqual(1);

    const back = await readStoredFile(picture.key);
    expect(back && Buffer.from(back.body).equals(picture.body)).toBe(true);

    // The shop's rows, the same in every table.
    const tables = ['tenants', ...(await tenantTables())];
    const before = await asOwner((client) => shopRows(client, shop.tenantId, tables));
    expect(await inRestored('owner', (client) => shopRows(client, shop.tenantId, tables))).toEqual(before);

    // Row-level security and its policies, as they were.
    expect(await inRestored('owner', guards)).toEqual(await asOwner(guards));

    // The waiting message has its job again, for when it was due.
    const jobs = await inRestored('owner', (client) =>
      client.query<{ startAfter: Date; tenantId: string }>(
        "SELECT start_after AS \"startAfter\", data->>'tenantId' AS \"tenantId\" FROM pgboss.job WHERE name = 'messages.send' AND data->>'messageId' = $1",
        [waiting.id],
      ),
    );
    expect(jobs.rows).toEqual([{ startAfter: waiting.sendAt, tenantId: shop.tenantId }]);

    // The app's role: no shop without one named, its own when named, and still no way to rewrite history.
    await inRestored('app', async (client) => {
      expect((await client.query<{ n: string }>('SELECT count(*) AS n FROM tenants')).rows[0]!.n).toBe('0');
      expect((await client.query<{ id: string }>('SELECT app_shop_ids() AS id')).rows.map((r) => r.id)).toContain(shop.tenantId);
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [shop.tenantId]);
      expect((await client.query<{ id: string }>('SELECT id FROM tenants')).rows).toEqual([{ id: shop.tenantId }]);
      await client.query('COMMIT');
      await expect(client.query('DELETE FROM audit_logs')).rejects.toThrow(/permission denied/);
      await expect(client.query('SELECT count(*) FROM _prisma_migrations')).rejects.toThrow(/permission denied/);
    });
  });

  it('shares the files that haven’t changed with the backup before, and clears what unfinished ones left', { timeout: 60_000 }, async () => {
    expect(backupDir).not.toBe('');
    const inside = path.join('files', ...picture.key.split('/'));
    const damaged = { key: `shops/${shop.tenantId}/design-${randomBytes(8).toString('hex')}.png`, body: randomBytes(1024) };
    await writeStoredFile(damaged.key, damaged.body, 'image/png');
    const first = await pnpm(['backup', folder]);
    expect(first.code).toBe(0);
    const firstDir = /Backup made in (.+)/.exec(first.out)![1]!;
    // The same picture, once on the disk; a new file has nothing to share.
    expect((await stat(path.join(firstDir, inside))).ino).toBe((await stat(path.join(backupDir, inside))).ino);

    // A copy damaged since isn't passed on. Two backups stopped halfway, long ago and just now.
    const damagedInside = path.join('files', ...damaged.key.split('/'));
    await writeFile(path.join(firstDir, damagedInside), 'damaged');
    const now = new Date().toISOString().replace(/[:.]/g, '-');
    for (const name of ['2026-01-05T01-30-00-000Z.unfinished', '2026-01-06T01-30-00-000Z', `${now}.unfinished`]) {
      await mkdir(path.join(folder, name));
      await writeFile(path.join(folder, name, 'database.dump'), 'half of it');
    }
    const second = await pnpm(['backup', folder]);
    expect(second.code).toBe(0);
    expect(second.out).toContain('Removed what 2 unfinished backups left.');
    const secondDir = /Backup made in (.+)/.exec(second.out)![1]!;
    expect((await readFile(path.join(secondDir, damagedInside))).equals(damaged.body)).toBe(true);
    expect((await stat(path.join(secondDir, inside))).ino).toBe((await stat(path.join(backupDir, inside))).ino);
    expect((await readdir(folder)).sort()).toEqual(['notes', 'recent', `${now}.unfinished`, ...[backupDir, firstDir, secondDir].map((dir) => path.basename(dir))].sort());
  });

  it('leaves nothing behind when it fails', { timeout: 60_000 }, async () => {
    const before = (await readdir(folder)).sort();
    // The app's role reads one shop at a time: a backup made with it would be partial.
    const failed = await pnpm(['backup', folder], { DATABASE_OWNER_URL: process.env.DATABASE_URL! });
    expect(failed.code).toBe(1);
    expect(failed.out).not.toContain('Backup made in');
    expect((await readdir(folder)).sort()).toEqual(before);
  });

  it('refuses a database already in use, and a database file that is not the one the backup made', { timeout: 60_000 }, async () => {
    expect(backupDir).not.toBe('');
    const again = await pnpm(['restore', backupDir], restoredEnv());
    expect(again.out).toContain('already has');
    expect(again.code).toBe(1);

    const changed = path.join(folder, 'changed');
    await mkdir(changed);
    await copyFile(path.join(backupDir, 'manifest.json'), path.join(changed, 'manifest.json'));
    const dump = await readFile(path.join(backupDir, 'database.dump'));
    const last = dump.length - 1;
    dump[last] = dump[last]! ^ 0xff;
    await writeFile(path.join(changed, 'database.dump'), dump);
    const refused = await pnpm(['restore', changed], restoredEnv());
    expect(refused.out).toContain('checksum differs');
    expect(refused.code).toBe(1);
  });

  it('brings a backup made before an update up to this version', { timeout: 120_000 }, async () => {
    expect(created).toContain(RESTORED);
    // The restored copy, as the version before the signs of life had it.
    await inRestored('owner', async (client) => {
      await client.query('DROP TABLE system_beats');
      await client.query("DELETE FROM _prisma_migrations WHERE migration_name LIKE '%_signs_of_life'");
    });
    const older = path.join(folder, 'older');
    const backup = await pnpm(['backup', older], restoredEnv());
    expect(backup.code).toBe(0);
    const [made] = await readdir(older);

    await asOwner((client) => client.query(`CREATE DATABASE ${FROM_OLDER}`));
    created.push(FROM_OLDER);
    const restore = await pnpm(['restore', path.join(older, made!)], restoredEnv(FROM_OLDER));
    expect(restore.out).toContain('every count as in the backup');
    expect(restore.code).toBe(0);
    // The table the update brought, open to the app; and the shop, as it was.
    expect((await inRestored('app', (client) => client.query<{ name: string }>('SELECT name FROM system_beats'), FROM_OLDER)).rows).toEqual([{ name: 'counting' }]);
    const tables = ['tenants', ...(await tenantTables())];
    expect(await inRestored('owner', (client) => shopRows(client, shop.tenantId, tables), FROM_OLDER)).toEqual(await inRestored('owner', (client) => shopRows(client, shop.tenantId, tables)));
  });
});
