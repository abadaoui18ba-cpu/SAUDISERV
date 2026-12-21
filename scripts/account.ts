/**
 * Accounts, for Khayt's team (decisions 259 and 277):
 *
 *   pnpm account reset-link <email>
 *
 * prints a link that sets a new password for the account with that address. It works once, for
 * an hour, and signs the account out everywhere. Send it to the account's owner yourself, once you
 * know it is them who asked (with emails on, the forgot-password page emails such links itself).
 *
 *   pnpm account confirm <email>
 *
 * confirms the account's email address by hand, when you know it is the owner's but its inbox
 * can't receive the code yet (an address on Khayt's own domain before its mailbox works, say).
 */
import 'dotenv/config';
import { normalizeEmail, RESET_LINK_MINUTES } from '@/domain/accounts';
import { formatDateTime } from '@/i18n/format';
import { resetLinkFor } from '@/server/auth/accounts';
import { confirmAddressByHand } from '@/server/auth/emails';

const USAGE = 'Use: pnpm account reset-link <email>, or pnpm account confirm <email>';

async function main() {
  const [command, typed] = process.argv.slice(2);
  if (command !== 'reset-link' && command !== 'confirm') throw new Error(USAGE);
  const email = normalizeEmail(typed);
  if (!email) throw new Error(`Not an email address: ${typed ?? '(none)'}. ${USAGE}`);

  if (command === 'confirm') {
    const done = await confirmAddressByHand(email);
    if (done === 'none') throw new Error(`No account uses ${email}.`);
    console.log(done === 'confirmed' ? `Confirmed: ${email} opens Khayt without a code.` : `${email} was already confirmed.`);
    return;
  }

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
