import 'server-only';
import type { ModulePort } from '../registry';
import { cutterDone, noteCut } from './cuts';
import { attention } from './desk';
import { goods, priceRolls, putBack, rollsNow, takeIn, takeOut } from './goods';
import { costOf, entryOf, metrePrices, usedByMonth } from './ledger';
import { clothOf, clothOffers, forget, keptAbout, readCloth } from './order-cloth';

/** What the stock offers the rest of Khayt. */
export const port: ModulePort = {
  take: (tx, event) => noteCut(tx, event.entityId),
  attention,
  clothOffers,
  readCloth,
  clothOf,
  keptAbout,
  forget,
  cutterDone,
  goods,
  takeIn,
  takeOut,
  putBack,
  rollsNow,
  priceRolls,
  entryOf,
  usedByMonth,
  costOf,
  metrePrices,
};
