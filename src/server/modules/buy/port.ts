import 'server-only';
import type { ModulePort } from '../registry';
import { attention, cameWith, namesOf } from './desk';
import { entryOf, owing } from './ledger';
import { coming } from './need';

/** What purchasing offers the rest of Khayt. */
export const port: ModulePort = { attention, onTheWay: coming, cameWith, namesOf, entryOf, owing };
