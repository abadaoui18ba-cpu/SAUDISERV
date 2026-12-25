/**
 * Who sees what of the stock (decision 415): the owner everything; the cutter, who has the permission
 * "stock", everything except amounts; the front desk the cloth and what is held, without prices.
 */
import { can, canManageShop, type Role } from '../../roles';

/** The pages of the stock, in their order. */
export const STOCK_TABS = ['cloth', 'cut', 'supplies', 'count', 'own', 'log', 'offcuts', 'pace'] as const;
export type StockTab = (typeof STOCK_TABS)[number];

const DESK: readonly StockTab[] = ['cloth', 'cut', 'own'];
const KEEPER: readonly StockTab[] = ['cut', 'cloth', 'supplies', 'count', 'offcuts'];

/** Takes rolls in, records cuts, counts and writes off. */
export function keepsStock(role: Role): boolean {
  return can(role, 'stock');
}

/** Says what an order is made from: whoever takes orders, and whoever keeps the stock. */
export function choosesCloth(role: Role): boolean {
  return can(role, 'takeOrders') || keepsStock(role);
}

/** Opens the stock's pages at all. */
export const seesStock = choosesCloth;

/** What the cloth cost and what it is worth. */
export function seesCosts(role: Role): boolean {
  return canManageShop(role);
}

/** The pages a role opens, its first one first. */
export function stockTabs(role: Role): readonly StockTab[] {
  if (canManageShop(role)) return STOCK_TABS;
  if (keepsStock(role)) return KEEPER;
  return seesStock(role) ? DESK : [];
}
