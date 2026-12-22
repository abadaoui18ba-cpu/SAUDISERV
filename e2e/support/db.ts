/**
 * The browser tests' own access to the database, as its owner: the texts the development
 * SMS driver keeps (to read the codes), a session for the demo shop's owner, made-up numbers and
 * email addresses, and clearing what earlier runs left behind. The browser tests write to the
 * database they are given: never point them at a database with real shops in it.
 */
import 'dotenv/config';
import { execFile } from 'node:child_process';
import { createHash, createHmac, randomBytes, scryptSync } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import { normalizeSaudiMobile } from '../../src/domain/phone';

/** The demo shop "Al Noor Tailoring" (prisma/seed/demo-shop.ts). */
export const DEMO_TENANT_ID = 'a1000000-0000-4000-8000-000000000001';

/** Every number the browser tests make up starts with this (050 9…), so a later run can remove it. */
export const TEST_MOBILE_PREFIX = '+966509';

/** Every email address the browser tests make up matches this (e2e-…@example.com), so a later run can remove its account. */
export const TEST_EMAIL_PATTERN = 'e2e-%@example.com';

/** Marks the sessions the tests start directly, so a later run can remove them. */
export const TEST_USER_AGENT = 'khayt-e2e';

/** The campaign source of the pages the visit tests open (utm_source), so a later run can remove the browsers they recorded. */
export const TEST_VISIT_SOURCE = 'khayt-e2e';

/** The English names of the plans the tests make start with this; global-setup.ts removes them. */
export const TEST_PLAN_PATTERN = 'e2e %';

export async function asOwner<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL is not set. The browser tests read the database: see CLAUDE.md.');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export function demoOwnerMobile(): string {
  const typed = process.env.DEMO_OWNER_MOBILE?.trim() || '+966500000001';
  const mobile = normalizeSaudiMobile(typed);
  if (!mobile) throw new Error(`DEMO_OWNER_MOBILE is not a Saudi mobile number: ${typed}`);
  return mobile;
}

export interface TestMobile {
  /** as typed at the counter: 0509XXXXXX */
  local: string;
  /** as stored: +966509XXXXXX */
  e164: string;
}

let made = 0;

/** A made-up number for one test, unique within the run: the worker's index, then a count. */
export function testMobile(workerIndex: number): TestMobile {
  const digits = `${String(workerIndex % 100).padStart(2, '0')}${String(made++ % 10_000).padStart(4, '0')}`;
  return { local: `0509${digits}`, e164: `${TEST_MOBILE_PREFIX}${digits}` };
}

/** A made-up email address for one test, unique across runs. */
export function testEmail(workerIndex: number): string {
  return `e2e-${workerIndex}-${randomBytes(5).toString('hex')}@example.com`;
}

/** A keyed hash, as src/server/auth/crypto.ts makes it for the limits (HMAC-SHA-256 with AUTH_SECRET). */
export function keyedHash(purpose: string, value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set: the browser tests find what the app counted (see .env.example).');
  return createHmac('sha256', secret).update(`${purpose}\u0000${value}`).digest('base64url');
}

/** A link to choose a new password, made by the script Khayt's team runs (`pnpm account reset-link`). Returns its address. */
export async function resetLink(email: string): Promise<string> {
  const { stdout } = await promisify(execFile)('pnpm', ['-s', 'account', 'reset-link', email], { timeout: 60_000 });
  const url = /https?:\/\/\S+\/password\/[\w-]+/.exec(stdout)?.[0];
  if (!url) throw new Error(`No link in: ${stdout}`);
  return url;
}

/** The network addresses the browsers' requests come from, on this machine. */
export const TEST_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

/**
 * The last message kept for a number by the development provider. Customer messages go through
 * the worker, so it waits for one (up to 10 seconds); with `containing`, for one that says it.
 */
export async function lastText(e164: string, containing?: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const { rows } = await asOwner((c) =>
      c.query<{ body: string }>('SELECT body FROM dev_outbox WHERE to_number = $1 ORDER BY created_at DESC LIMIT 1', [e164]),
    );
    if (rows[0] && (!containing || rows[0].body.includes(containing))) return rows[0].body;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No text message to ${e164}${containing ? ` containing ${containing}` : ''}`);
}

/** The last email the development outbox kept for an address (waiting up to 10 seconds for one): its subject and text. */
export async function lastEmail(to: string, containing?: string): Promise<{ subject: string; body: string }> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const { rows } = await asOwner((c) =>
      c.query<{ subject: string; body: string }>(
        `SELECT subject, body FROM dev_outbox WHERE to_number = $1 AND channel = 'email' ORDER BY created_at DESC LIMIT 1`,
        [to],
      ),
    );
    if (rows[0] && (!containing || rows[0].body.includes(containing))) return rows[0];
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email to ${to}${containing ? ` containing ${containing}` : ''}`);
}

/** How many emails the development outbox kept for an address. */
export async function emailsTo(to: string): Promise<number> {
  const { rows } = await asOwner((c) => c.query<{ n: number }>(`SELECT count(*)::int AS n FROM dev_outbox WHERE to_number = $1 AND channel = 'email'`, [to]));
  return rows[0]?.n ?? 0;
}

/** The link to choose a new password in an email. */
export function passwordLinkIn(text: string): string {
  const url = /https?:\/\/\S+\/password\/[\w-]+/.exec(text)?.[0];
  if (!url) throw new Error(`No link in: ${text}`);
  return new URL(url).pathname;
}

/** The address of a confirmation email's button. */
export function confirmLinkIn(text: string): string {
  const url = /https?:\/\/\S+\/confirm\/link\/[0-9a-f]{32}[\w-]{43}/.exec(text)?.[0];
  if (!url) throw new Error(`No confirmation link in: ${text}`);
  return new URL(url).pathname;
}

/** How many texts the development provider kept for a number. */
export async function textsTo(e164: string): Promise<number> {
  const { rows } = await asOwner((c) => c.query<{ n: number }>('SELECT count(*)::int AS n FROM dev_outbox WHERE to_number = $1', [e164]));
  return rows[0]?.n ?? 0;
}

export interface ShopMessage {
  id: string;
  kind: string;
  status: string;
}

/** A shop's messages to a number, oldest first, as its outbox keeps them. */
export async function messagesTo(e164: string): Promise<ShopMessage[]> {
  const { rows } = await asOwner((c) => c.query<ShopMessage>('SELECT id, kind, status FROM outbound_messages WHERE to_number = $1 ORDER BY created_at, id', [e164]));
  return rows;
}

/**
 * The token of the link that stops offers, made from the offer's id as src/server/link-tokens.ts
 * makes it: an offer waits for the hours offers go in, so a test can't count on its text.
 */
export function optOutToken(messageId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set: the browser tests make the links the app makes (see .env.example).');
  const key = createHmac('sha256', secret).update('khayt customer links v1').digest();
  return createHmac('sha256', key).update(`optOut:${messageId}`).digest('base64url');
}

/** The sign-in code in a text message. */
export function codeIn(text: string): string {
  const code = /\b(\d{6})\b/.exec(text)?.[1];
  if (!code) throw new Error(`No code in: ${text}`);
  return code;
}

/** The language and theme kept on an account. */
export async function savedPreferences(e164: string): Promise<{ locale: string | null; theme: string | null }> {
  const { rows } = await asOwner((c) => c.query<{ locale: string | null; theme: string | null }>('SELECT locale, theme FROM users WHERE mobile = $1', [e164]));
  if (!rows[0]) throw new Error(`No account for ${e164}`);
  return rows[0];
}

/**
 * A session for the demo shop's owner, written straight into the database: the tests that
 * aren't about signing in skip the code screens (and the limit on codes per network address).
 * Returns the cookie's value.
 */
export async function demoOwnerSession(): Promise<string> {
  return sessionFor(demoOwnerMobile(), DEMO_TENANT_ID, 'The demo owner has no account: run `pnpm db:seed` with DEMO_OWNER_MOBILE set.');
}

/**
 * A new account for this number, signed in, written straight into the database as if the person
 * had just typed the code: for tests that start a shop but aren't about signing in (the code
 * screens have their own tests, and codes per network address are limited). Returns the cookie's value.
 */
export async function newAccountSession(e164: string): Promise<string> {
  await asOwner((c) =>
    c.query('INSERT INTO users (id, mobile, created_at, updated_at, last_sign_in_at) VALUES (gen_random_uuid(), $1, now(), now(), now())', [e164]),
  );
  return sessionFor(e164);
}

/** A password's stored form, as src/server/auth/passwords.ts makes it (scrypt, N = 2^15, r = 8, p = 3). */
function passwordHash(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 160 * 1024 * 1024 });
  return ['scrypt', 15, 8, 3, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * A new account with this email address and password, signed in, written straight into the
 * database as if the person had just signed up and confirmed the address: for tests that need an
 * account with a password but aren't about the sign-up form (new accounts per network address are
 * limited). Returns the cookie's value.
 */
export async function newEmailAccountSession(account: { name: string; email: string; password: string }): Promise<string> {
  await asOwner((c) =>
    c.query(
      'INSERT INTO users (id, email, name, password_hash, email_verified_at, created_at, updated_at, last_sign_in_at) VALUES (gen_random_uuid(), $1, $2, $3, now(), now(), now(), now())',
      [account.email, account.name, passwordHash(account.password)],
    ),
  );
  return sessionFor(account.email);
}

/** Forgets that the account confirmed its address and every code it was sent, as for an account made before Khayt sent emails. */
export async function unconfirm(email: string): Promise<void> {
  await asOwner(async (c) => {
    await c.query('UPDATE users SET email_verified_at = NULL WHERE email = $1', [email]);
    await c.query('DELETE FROM email_codes WHERE user_id = (SELECT id FROM users WHERE email = $1)', [email]);
  });
}

/**
 * A session for the account with this number (or email address), written straight into the
 * database, as on a second device of theirs (a text message would wait a minute after the last
 * one). It opens `tenantId`, or the first shop they work at. Returns the cookie's value.
 */
export async function sessionFor(who: string, tenantId?: string, missing = `No account for ${who}`): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('base64url');
  await asOwner(async (c) => {
    const { rows } = await c.query<{ id: string; tenant_id: string | null }>(
      `SELECT u.id, (SELECT s.tenant_id FROM staff s WHERE s.user_id = u.id AND s.active ORDER BY s.created_at LIMIT 1) AS tenant_id
         FROM users u WHERE u.mobile = $1 OR u.email = $1`,
      [who],
    );
    const user = rows[0];
    if (!user) throw new Error(missing);
    await c.query(
      `INSERT INTO sessions (id, user_id, token_hash, active_tenant_id, expires_at, user_agent)
       VALUES (gen_random_uuid(), $1, $2, $3, now() + interval '1 day', $4)`,
      [user.id, tokenHash, tenantId ?? user.tenant_id, TEST_USER_AGENT],
    );
  });
  return token;
}
