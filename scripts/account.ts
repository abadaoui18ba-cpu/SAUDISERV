/**
 * Accounts, for Khayt's team (decisions 259, 277 and 345):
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
 *
 *   pnpm account set-email <05…> <email>
 *
 * gives an account made with a mobile number an email address, and prints a link that sets its
 * password: while no provider sends texts, nobody signs in with a texted code.
 */
import 'dotenv/config';
import { normalizeEmail, RESET_LINK_MINUTES } from '@/domain/accounts';
import { normalizeSaudiMobile } from '@/domain/phone';
import { formatDateTime } from '@/i18n/format';
import { giveEmail, resetLinkFor } from '@/server/auth/accounts';
import { confirmAddressByHand } from '@/server/auth/emails';

const USAGE = 'Use: pnpm account reset-link <email>, pnpm account confirm <email>, or pnpm account set-email <05…> <email>';

const NOT_GIVEN = {
  none: 'No account uses that mobile number.',
  hasEmail: 'That account already has an email address: pnpm account reset-link <email> makes a link to set its password.',
  emailTaken: 'Another account already uses that email address.',
} as const;

function printLink(email: string, link: { url: string; endsAt: Date }) {
  console.log(`A link to choose a new password for ${email}. It works once, for ${RESET_LINK_MINUTES} minutes (until ${formatDateTime(link.endsAt, 'en')}, Riyadh time):`);
  console.log(`\n${link.url}\n`);
  console.log('Send it only to the account’s owner.');
}

async function main() {
  const [command, ...words] = process.argv.slice(2);
  if (command !== 'reset-link' && command !== 'confirm' && command !== 'set-email') throw new Error(USAGE);
  const typed = command === 'set-email' ? words[1] : words[0];
  const email = normalizeEmail(typed);
  if (!email) throw new Error(`Not an email address: ${typed ?? '(none)'}. ${USAGE}`);

  if (command === 'set-email') {
    const mobile = normalizeSaudiMobile(words[0] ?? '');
    if (!mobile) throw new Error(`Not a Saudi mobile number: ${words[0] ?? '(none)'}. ${USAGE}`);
    const given = await giveEmail(mobile, email);
    if (!given.ok) throw new Error(NOT_GIVEN[given.reason]);
    printLink(email, given);
    return;
  }

  if (command === 'confirm') {
    const done = await confirmAddressByHand(email);
    if (done === 'none') throw new Error(`No account uses ${email}.`);
    console.log(done === 'confirmed' ? `Confirmed: ${email} opens Khayt without a code.` : `${email} was already confirmed.`);
    return;
  }

  const link = await resetLinkFor(email);
  if (!link) throw new Error(`No account uses ${email}.`);
  printLink(email, link);
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
