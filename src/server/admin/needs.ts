import 'server-only';
import { khaytNeeds, type KhaytNeed } from '@/domain/admin';
import { emailsOn } from '../email';
import { contactOf, listPacks, subscriptionSettings } from '../subscription';

/** What Khayt still needs before shops can subscribe by themselves (decision 366), for the console's first page. */
export async function missingNeeds(): Promise<KhaytNeed[]> {
  const [settings, packs] = await Promise.all([subscriptionSettings(), listPacks('shown')]);
  return khaytNeeds({ contact: contactOf(settings), iban: settings.iban, shownPrices: packs.map((p) => p.prices), emails: emailsOn() });
}
