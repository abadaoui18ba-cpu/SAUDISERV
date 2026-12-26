import 'server-only';
import { addDays, daysBetween, riyadhDay } from '@/domain/calendar';
import { offersByHandToday } from '../../messages';
import { HAND_OFFERS_A_DAY, sendTime } from '@/domain/messages';
import { nextEid, SEASON_DAYS } from '@/domain/modules/reach/season';
import { eidDays } from '../../seasons';
import type { TenantDb } from '../../tenant';
import type { ModuleAlert, ModulePort } from '../registry';
import { occasionsOf, ofCustomer, pressing } from './occasions';
import { offersFor, tookOffer } from './offers';
import { eidOrders } from './season';

/** So many days before Eid, a shop that hasn't chosen its last day hears about it. */
const ASK_DAYS = 75;

/** What the marketing asks of the owner: Eid's last day, offers waiting to be sent, and occasions close by. */
async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const today = riyadhDay(now), alerts: ModuleAlert[] = [], eid = nextEid(await eidDays(today, addDays(today, SEASON_DAYS)), today);
  if (eid && daysBetween(today, eid.day) <= ASK_DAYS && !(await eidOrders(tx, today))) alerts.push({ key: 'reachEid', count: daysBetween(today, eid.day), href: '/marketing' });
  if (sendTime('marketing', now) <= now) {
    const waiting = await tx.outboundMessage.count({ where: { byHand: true, kind: 'marketing', status: 'queued' } }), left = HAND_OFFERS_A_DAY - (waiting ? await offersByHandToday(tx, now) : 0);
    if (waiting && left > 0) alerts.push({ key: 'reachSend', count: Math.min(waiting, left), href: '/marketing?tab=campaigns' });
  }
  const soon = await pressing(tx, now);
  if (soon) alerts.push({ key: 'reachOccasion', count: soon, href: '/marketing?tab=family' });
  return alerts;
}

/** What the marketing offers the rest of Khayt. What it writes about a customer goes with them, by the foreign keys: it has nothing to forget. */
export const port: ModulePort = { attention, offersFor, tookOffer, eidOrders, ofCustomer, occasionsOf };
