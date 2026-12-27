/**
 * How shops reach Khayt's team (decision 379): the WhatsApp number and the email address that each
 * shop's owner finds on their dashboard, and that the landing page, the sign-in pages and the
 * subscription page show. The console's Subscription page changes the same two.
 *
 *   pnpm contact                        what they are now
 *   pnpm contact <05XXXXXXXX> <email>   saves both, or only the one given
 */
import 'dotenv/config';
import { normalizeEmail } from '@/domain/accounts';
import { formatSaudiMobile, normalizeSaudiMobile } from '@/domain/phone';
import { saveContact } from '@/server/admin/subscription';
import { contactOf, subscriptionSettings } from '@/server/subscription';

const USAGE = 'Use: pnpm contact <05XXXXXXXX> <email>, or only one of the two; with neither, it says what they are now.';

async function main() {
  const words = process.argv.slice(2);
  // A number may be typed with its spaces: 05X XXX XXXX.
  const number = words.filter((word) => !word.includes('@')).join('');
  const [address, second] = words.filter((word) => word.includes('@'));
  const whatsapp = number ? normalizeSaudiMobile(number) : null;
  const contactEmail = address ? normalizeEmail(address) : null;
  if (number && !whatsapp) throw new Error(`Not a Saudi mobile number: ${number}. ${USAGE}`);
  if (address && !contactEmail) throw new Error(`Not an email address: ${address}. ${USAGE}`);
  if (second) throw new Error(`Two email addresses: ${address} and ${second}. ${USAGE}`);

  if (whatsapp || contactEmail) await saveContact({ ...(whatsapp ? { whatsapp } : {}), ...(contactEmail ? { contactEmail } : {}) });
  const now = contactOf(await subscriptionSettings());
  console.log(`WhatsApp: ${now.whatsapp ? formatSaudiMobile(now.whatsapp) : 'none'}`);
  console.log(`Email:    ${now.email ?? 'none'}`);
  if (whatsapp || contactEmail) console.log('Saved: shops see it from now on. It can also be changed in the console, under Subscription.');
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
