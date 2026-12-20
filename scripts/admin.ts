/**
 * Khayt's admins: the people from Khayt's own team who may open the visits and leads screens
 * (/admin/leads), once signed in with their mobile number.
 *
 *   pnpm admin list
 *   pnpm admin add 05XXXXXXXX
 *   pnpm admin remove 05XXXXXXXX
 *
 * It connects as the database owner (DATABASE_OWNER_URL): the app itself can only read the list,
 * so nobody can make themselves an admin from the app.
 */
import 'dotenv/config';
import pg from 'pg';
import { formatSaudiMobile, normalizeSaudiMobile } from '@/domain/phone';

const USAGE = 'Use: pnpm admin list | pnpm admin add <mobile> | pnpm admin remove <mobile>';

async function main() {
  const [command, number] = process.argv.slice(2);
  const ownerUrl = process.env.DATABASE_OWNER_URL;
  if (!ownerUrl) throw new Error('DATABASE_OWNER_URL is not set. Copy .env.example to .env and fill it in.');
  if (command !== 'list' && command !== 'add' && command !== 'remove') throw new Error(USAGE);
  const mobile = command === 'list' ? null : normalizeSaudiMobile(number ?? '');
  if (command !== 'list' && !mobile) throw new Error(`Not a Saudi mobile number: ${number ?? '(none)'}. ${USAGE}`);

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    if (command === 'add') {
      const added = await client.query('INSERT INTO admins (mobile) VALUES ($1) ON CONFLICT (mobile) DO NOTHING', [mobile]);
      console.log(added.rowCount ? `Added ${formatSaudiMobile(mobile!)}: once signed in with this number, /admin/leads opens.` : `${formatSaudiMobile(mobile!)} is already an admin.`);
    } else if (command === 'remove') {
      const removed = await client.query('DELETE FROM admins WHERE mobile = $1', [mobile]);
      console.log(removed.rowCount ? `Removed ${formatSaudiMobile(mobile!)}.` : `${formatSaudiMobile(mobile!)} was not an admin.`);
    }
    const { rows } = await client.query<{ mobile: string; created_at: Date }>('SELECT mobile, created_at FROM admins ORDER BY created_at, mobile');
    console.log(rows.length ? `Admins (${rows.length}):` : 'No admins yet: pnpm admin add <mobile>');
    for (const row of rows) console.log(`  ${formatSaudiMobile(row.mobile)}  since ${row.created_at.toISOString().slice(0, 10)}`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
