import 'server-only';
import { managesProducts, sellsProducts } from '@/domain/modules/retail/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Sells, takes back, counts, takes in and moves: the owner and the front desk. */
export function assertSellsProducts(viewer: Viewer): void {
  if (!sellsProducts(viewer.role)) throw new PermissionError('Only the owner and the front desk sell the products');
}

/** Items and prices, discounts, what is written off, and what things cost and earn: the owner's. */
export function assertManagesProducts(viewer: Viewer): void {
  if (!managesProducts(viewer.role)) throw new PermissionError('Only the owner manages the products');
}
