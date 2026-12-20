import 'server-only';
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { normalizePassword } from '@/domain/accounts';

/**
 * Passwords are kept as scrypt hashes (decision 261), with their parameters and salt:
 * `scrypt$<log2 N>$<r>$<p>$<salt>$<key>`, base64url. Raising the parameters later leaves the
 * stored hashes readable.
 */
const PARAMS = { logN: 15, r: 8, p: 3 } as const;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
/** Enough for N = 2^17 at r = 8 (128 MB): a stored hash can't ask for more. */
const MAX_LOG_N = 17;
const MAX_MEMORY = 160 * 1024 * 1024;

function derive(password: string, salt: Buffer, params: { logN: number; r: number; p: number }): Promise<Buffer> {
  const options: ScryptOptions = { N: 2 ** params.logN, r: params.r, p: params.p, maxmem: MAX_MEMORY };
  return new Promise((resolve, reject) => {
    scrypt(normalizePassword(password), salt, KEY_BYTES, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** The stored form of a new password. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, PARAMS);
  return ['scrypt', PARAMS.logN, PARAMS.r, PARAMS.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

function parse(stored: string) {
  const [kind, logN, r, p, salt, key] = stored.split('$');
  const params = { logN: Number(logN), r: Number(r), p: Number(p) };
  if (kind !== 'scrypt' || !salt || !key) return null;
  if (!Number.isInteger(params.logN) || params.logN < 10 || params.logN > MAX_LOG_N) return null;
  if (!Number.isInteger(params.r) || params.r < 1 || params.r > 16 || !Number.isInteger(params.p) || params.p < 1 || params.p > 16) return null;
  return { params, salt: Buffer.from(salt, 'base64url'), key: Buffer.from(key, 'base64url') };
}

/** Whether the password typed is the one stored. Compared in constant time. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed || parsed.key.length !== KEY_BYTES) return false;
  const key = await derive(password, parsed.salt, parsed.params);
  return timingSafeEqual(key, parsed.key);
}

let dummy: Promise<string> | undefined;

/**
 * Does the work of checking a password against nothing: an address without an account, or an
 * account without a password, takes as long to refuse as a wrong password.
 */
export async function verifyNothing(password: string): Promise<false> {
  dummy ??= hashPassword(randomBytes(16).toString('base64url'));
  await verifyPassword(password, await dummy);
  return false;
}
