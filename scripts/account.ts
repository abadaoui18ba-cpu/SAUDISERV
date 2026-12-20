/**
 * Accounts, for Khayt's team (decision 259):
 *
 *   pnpm account reset-link <email>
 *
 * prints a link that sets a new password for the account with that address. It works once, for
 * an hour, and signs the account out everywhere. Khayt sends no emails yet: send the link to the
 * account's owner yourself, once you know it is them who asked.
 */
import 'dotenv/config';
import { normalizeEmail, RESET_LINK_MINUTES } from '@/domain/accounts';
import { formatDateTime } from '@/i18n/format';
import { resetLinkFor } from '@/server/auth/accounts';

const USAGE = 'Use: pnpm account reset-link <email>';

async function main() {
  const [command, typed] = process.argv.slice(2);
  if (command !== 'reset-link') throw new Error(USAGE);
  const email = normalizeEmail(typed);
  if (!email) throw new Error(`Not an email address: ${typed ?? '(none)'}. ${USAGE}`);

  const link = await resetLinkFor(email);
  if (!link) throw new Error(`No account uses ${email}.`);
  console.log(`A link to choose a new password for ${email}. It works once, for ${RESET_LINK_MINUTES} minutes (until ${formatDateTime(link.endsAt, 'en')}, Riyadh time):`);
  console.log(`\n${link.url}\n`);
  console.log('Send it only to the account’s owner.');
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
