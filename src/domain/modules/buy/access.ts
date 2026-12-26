/**
 * Who sees what of purchasing (decision 433): the owner everything; the cutter, who has the permission
 * "stock", the orders and what to order, without a single amount, and receives the goods.
 */
import { can, canManageShop, type Role } from '../../roles';

/** The pages of purchasing, in their order. */
export const BUY_TABS = ['orders', 'need', 'bills', 'suppliers', 'record'] as const;
export type BuyTab = (typeof BUY_TABS)[number];

const RECEIVER: readonly BuyTab[] = ['orders', 'need'];

/** Orders, invoices, payments and suppliers: everything that costs the shop money. */
export function buys(role: Role): boolean {
  return canManageShop(role);
}

/** Receives the goods, and opens purchasing at all. */
export function receives(role: Role): boolean {
  return can(role, 'stock');
}

/** The pages a role opens, its first one first. */
export function buyTabs(role: Role): readonly BuyTab[] {
  if (buys(role)) return BUY_TABS;
  return receives(role) ? RECEIVER : [];
}
