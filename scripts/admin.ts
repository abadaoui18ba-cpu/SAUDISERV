/**
 * Khayt's admins: the people from Khayt's own team who may open the admin console (/admin: the
 * shops, the accounts, the visits and leads). An admin is an account (decision 260), named by its email address, or by its
 * mobile number for an account made with a sign-in code.
 *
 *   pnpm admin list
 *   pnpm admin add <email | 05XXXXXXXX>
 *   pnpm admin remove <email | 05XXXXXXXX>
 *
 * Adding an address that has no account yet makes the account, without a password, and prints a
 * link to choose one (it works once, for an hour). So does an account whose address was never
 * confirmed (decision 369): whoever signed up first with it may not be its owner, so its password is
 * taken away and it is signed out everywhere. It connects as the database owner
 * (DATABASE_OWNER_URL): the app itself can only read the list, so nobody can make themselves an
 * admin from the app.
 */
import 'dotenv/config';
import pg from 'pg';
import { normalizeEmail, RESET_LINK_MINUTES } from '@/domain/accounts';
import { formatSaudiMobile, normalizeSaudiMobile } from '@/domain/phone';
import { resetUrl } from '@/server/auth/accounts';
import { uuidv7 } from '@/server/ids';

const USAGE = 'Use: pnpm admin list | pnpm admin add <email or mobile> | pnpm admin remove <email or mobile>';

type Who = { email: string; mobile?: undefined } | { mobile: string; email?: undefined };

function who(typed: string | undefined): Who {
  const email = normalizeEmail(typed);
  if (email) return { email };
  const mobile = normalizeSaudiMobile(typed ?? '');
  if (mobile) return { mobile };
  throw new Error(`Not an email address or a Saudi mobile number: ${typed ?? '(none)'}. ${USAGE}`);
}

const named = (w: Who) => w.email ?? formatSaudiMobile(w.mobile);

/** Makes the account with this address an admin, making the account first when there is none. */
async function addByEmail(client: pg.Client, email: string): Promise<void> {
  await client.query('BEGIN');
  try {
    type Row = { id: string; password_hash: string | null; google_sub: string | null; email_verified_at: Date | null; created_at: Date };
    const columns = 'id, password_hash, google_sub, email_verified_at, created_at';
    let user = (await client.query<Row>(`SELECT ${columns} FROM users WHERE email = $1 FOR UPDATE`, [email])).rows[0];
    const made = !user;
    user ??= (await client.query<Row>(`INSERT INTO users (id, email, created_at, updated_at) VALUES ($1, $2, now(), now()) RETURNING ${columns}`, [uuidv7(), email]))
      .rows[0]!;
    const added = await client.query('INSERT INTO admins (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [user.id]);
    // Nobody showed that the address is theirs: the console never opens to a password typed by who knows whom.
    const unproven = !!added.rowCount && !!user.password_hash && !user.google_sub && !user.email_verified_at;
    if (unproven) {
      await client.query('UPDATE users SET password_hash = NULL, updated_at = now() WHERE id = $1', [user.id]);
      await client.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
      user = { ...user, password_hash: null };
    }
    await client.query('COMMIT');

    if (made) console.log(`Made an account for ${email}, without a password yet.`);
    console.log(added.rowCount ? `Added ${email}: once signed in with this account, the console opens at /admin.` : `${email} is already an admin.`);
    if (unproven) {
      console.log(
        `\nThis account was made on ${user.created_at.toISOString().slice(0, 10)}, and nobody has confirmed that the address is theirs.` +
          `\nSo its password was taken away and it was signed out everywhere: its owner chooses a new one with the link below.`,
      );
    }
    if (!user.password_hash && !user.google_sub) {
      const { url } = resetUrl({ id: user.id, passwordHash: null, email }, 'team');
      console.log(`\nTo choose the account's password, open this link within ${RESET_LINK_MINUTES} minutes (it works once):\n${url}\n`);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

async function main() {
  const [command, typed] = process.argv.slice(2);
  const ownerUrl = process.env.DATABASE_OWNER_URL;
  if (!ownerUrl) throw new Error('DATABASE_OWNER_URL is not set. Copy .env.example to .env and fill it in.');
  if (command !== 'list' && command !== 'add' && command !== 'remove') throw new Error(USAGE);
  const person = command === 'list' ? null : who(typed);

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    if (command === 'add' && person?.email) {
      await addByEmail(client, person.email);
    } else if (command === 'add' && person?.mobile) {
      const added = await client.query('INSERT INTO admins (mobile) VALUES ($1) ON CONFLICT (mobile) DO NOTHING', [person.mobile]);
      console.log(added.rowCount ? `Added ${named(person)}: once signed in with this number, the console opens at /admin.` : `${named(person)} is already an admin.`);
    } else if (command === 'remove' && person) {
      const removed = person.email
        ? await client.query('DELETE FROM admins WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [person.email])
        : await client.query('DELETE FROM admins WHERE mobile = $1 OR user_id IN (SELECT id FROM users WHERE mobile = $1)', [person.mobile]);
      console.log(removed.rowCount ? `Removed ${named(person)}.` : `${named(person)} was not an admin.`);
    }

    const { rows } = await client.query<{ mobile: string | null; email: string | null; user_mobile: string | null; created_at: Date }>(
      `SELECT a.mobile, u.email, u.mobile AS user_mobile, a.created_at
         FROM admins a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at, a.mobile, u.email`,
    );
    console.log(rows.length ? `Admins (${rows.length}):` : 'No admins yet: pnpm admin add <email>');
    for (const row of rows) {
      const number = row.mobile ?? row.user_mobile;
      console.log(`  ${row.email ?? (number ? formatSaudiMobile(number) : '?')}  since ${row.created_at.toISOString().slice(0, 10)}`);
    }
  } finally {
    await client.end();
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
