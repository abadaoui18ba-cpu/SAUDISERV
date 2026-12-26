/**
 * Who does what with the products (decision 496): the front desk sells, takes back, counts, takes in what came
 * and moves it between branches. Items, prices, discounts, what is written off, and what things cost and earn
 * are the owner's.
 */
import { can, canManageShop, type Role } from '../../roles';

/** Opens the products, and sells them. */
export function sellsProducts(role: Role): boolean {
  return can(role, 'takeOrders');
}

/** Adds items and changes them, gives a discount, writes off, and sees what they cost. */
export function managesProducts(role: Role): boolean {
  return canManageShop(role);
}

/** The pages of the products, in their order. */
export const PRODUCT_TABS = ['items', 'sales', 'earned'] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

export function productTabs(role: Role): readonly ProductTab[] {
  if (managesProducts(role)) return PRODUCT_TABS;
  return sellsProducts(role) ? ['items', 'sales'] : [];
}
