import 'server-only';
import type { ModulePort } from '../registry';
import { attention, clock, clockOf } from './desk';
import { personChanged } from './files';
import { entryOf, payAhead, piecePay, wagesSoFar, workOf } from './ledger';

/** What people and pay offers the rest of Khayt. */
export const port: ModulePort = { attention, personChanged, clockOf, clock, entryOf, wagesSoFar, workOf, piecePay, payAhead };
