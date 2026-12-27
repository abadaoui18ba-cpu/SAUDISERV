import 'server-only';
import { activationOf, goneQuiet, isNewShop, needsHelp, planState, shopState, SHOP_DAYS, type Activation } from '@/domain/admin';
import { planNotice, shopAccess } from '@/domain/subscription';
import { db } from '../db';
import { allShops, type AdminShop } from './shops';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Shops each list of the overview shows at most */
const LIST = 5;

export interface Overview {
  /** Real shops (Khayt's demo left out) */
  shops: number;
  newShops: number;
  activeShops: number;
  quietShops: number;
  pausedShops: number;
  /** The subscription (decision 303): on their free days, and of them, ending within a day */
  trialShops: number;
  trialEnding: number;
  /** Paid time running, and of them, ending within 7 days; locked */
  subscribedShops: number;
  renewing: number;
  lockedShops: number;
  accounts: number;
  newAccounts: number;
  toConfirm: number;
  accountsOff: number;
  /** Orders made and messages sent in all real shops in the last 30 days (counts only) */
  orders30: number;
  messages30: number;
  /** How far the shops made in the last 30 days got */
  activation: Activation;
  newest: AdminShop[];
  toHelp: AdminShop[];
  quiet: AdminShop[];
}

/**
 * The first page of the console (decision 280): how many shops and accounts there are, how many
 * are used, where they stand with their subscription, how far new shops get, and which shops to
 * call. Counts only, never money.
 */
export async function adminOverview(now: Date = new Date()): Promise<Overview> {
  const since = new Date(now.getTime() - SHOP_DAYS.new * DAY_MS);
  const [shops, [people]] = await Promise.all([
    allShops(),
    db().$queryRaw<{ accounts: number; new_accounts: number; to_confirm: number; off: number }[]>`
      SELECT count(*)::int AS accounts,
             count(*) FILTER (WHERE created_at >= ${since})::int AS new_accounts,
             count(*) FILTER (WHERE email IS NOT NULL AND email_verified_at IS NULL)::int AS to_confirm,
             count(*) FILTER (WHERE disabled_at IS NOT NULL)::int AS off
        FROM users`,
  ]);
  const real = shops.filter((s) => !s.isDemo);
  const states = real.map((s) => shopState(s, now));
  const plans = real.map((s) => ({ plan: planState(s, now), notice: planNotice(shopAccess(s, now), now) }));
  return {
    shops: real.length,
    newShops: real.filter((s) => isNewShop(s, now)).length,
    activeShops: states.filter((s) => s === 'active').length,
    quietShops: states.filter((s) => s === 'quiet').length,
    pausedShops: states.filter((s) => s === 'paused').length,
    trialShops: plans.filter((p) => p.plan === 'trial').length,
    trialEnding: plans.filter((p) => p.plan === 'trial' && p.notice?.urgent).length,
    subscribedShops: plans.filter((p) => p.plan === 'subscribed').length,
    renewing: plans.filter((p) => p.plan === 'subscribed' && p.notice).length,
    lockedShops: plans.filter((p) => p.plan === 'locked').length,
    accounts: people?.accounts ?? 0,
    newAccounts: people?.new_accounts ?? 0,
    toConfirm: people?.to_confirm ?? 0,
    accountsOff: people?.off ?? 0,
    orders30: real.reduce((sum, s) => sum + s.orders30, 0),
    messages30: real.reduce((sum, s) => sum + s.messages30, 0),
    activation: activationOf(real, since),
    newest: real.slice(0, LIST),
    toHelp: real.filter((s) => needsHelp(s, now)).slice(0, LIST),
    quiet: real.filter((s) => goneQuiet(s, now)).slice(0, LIST),
  };
}
