/**
 * PostgreSQL's own tools (pg_dump, pg_restore) for the backup scripts. The connection comes from a
 * URL in .env and goes to the tool in its environment, so the password never shows in the list of
 * running programs.
 */
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, constants, createReadStream } from 'node:fs';
import { promisify } from 'node:util';

/** libpq's environment for a postgresql:// URL. */
export function pgEnv(url: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: u.hostname.replace(/^\[(.*)\]$/, '$1'),
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '')),
  };
  const sslmode = u.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;
  const sslrootcert = u.searchParams.get('sslrootcert');
  if (sslrootcert) env.PGSSLROOTCERT = sslrootcert;
  return env;
}

/** The database a URL names. */
export const databaseOf = (url: string) => decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));

/** Runs a program to its end, its messages shown as they come; rejects when it fails. */
export function run(command: string, args: string[], env: NodeJS.ProcessEnv, hint = ''): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', (err: NodeJS.ErrnoException) =>
      reject(err.code === 'ENOENT' ? new Error(`${command} was not found. ${hint}`.trim()) : err),
    );
    child.on('exit', (code, signal) => (code === 0 ? resolve() : reject(new Error(`${command} failed (${signal ?? `exit code ${code}`}). ${hint}`.trim()))));
  });
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** A stored file's key as a path under the backup's folder: letters, digits, dots, dashes and slashes, never "..". */
export function safeKey(key: string): boolean {
  return /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/.test(key) && !key.split('/').some((part) => part === '.' || part === '..');
}

/** What a backup folder holds (manifest.json). */
export interface Manifest {
  khaytBackup: 1;
  createdAt: string;
  postgres: string;
  lastMigration: string | null;
  database: { file: string; bytes: number; sha256: string; rows: Record<string, number> };
  files: { index: string; count: number; bytes: number; skipped: number };
}

/** One stored file in the backup (files.json). */
export interface FileEntry {
  key: string;
  bytes: number;
  contentType: string;
  sha256: string;
}

/** What to install when the tools of a server's version are missing. */
export const toolsHint = (major: number) =>
  `Install PostgreSQL's client tools of version ${major}, the server's (for example postgresql-client-${major}), or put them first in PATH.`;

/** The server's major version (16 for 16.15). */
export const majorOf = (serverVersionNum: string | number) => Math.floor(Number(serverVersionNum) / 10_000);

const runnable = (file: string) => new Promise<boolean>((resolve) => access(file, constants.X_OK, (err) => resolve(!err)));

/**
 * pg_dump or pg_restore of the server's major version. Another version doesn't do: pg_dump refuses
 * a newer server, and pg_restore of a newer version sends settings an older server doesn't know.
 * Debian and Ubuntu keep each version's tools in /usr/lib/postgresql/<version>/bin, where the
 * plain command may run another version; elsewhere, the one in PATH.
 */
export async function pgTool(name: 'pg_dump' | 'pg_restore', serverMajor: number): Promise<string> {
  const debian = `/usr/lib/postgresql/${serverMajor}/bin/${name}`;
  const command = (await runnable(debian)) ? debian : name;
  let version: string;
  try {
    version = (await promisify(execFile)(command, ['--version'])).stdout;
  } catch {
    throw new Error(`${name} was not found. ${toolsHint(serverMajor)}`);
  }
  const major = Number(/\(PostgreSQL\)\s+(\d+)/.exec(version)?.[1]);
  if (major !== serverMajor) throw new Error(`${command} is PostgreSQL ${major || 'of an unknown version'}'s, and the server is PostgreSQL ${serverMajor}. ${toolsHint(serverMajor)}`);
  return command;
}
