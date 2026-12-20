import { canOpen, type Role } from '@/domain/roles';

export type OrderDocument = 'tag' | 'sheet' | 'receipt';

/**
 * The tag goes with the order and the receipt with the customer; the workshop sheet carries
 * measurements, so only for those who open customers.
 */
export function canPrint(role: Role, document: OrderDocument): boolean {
  return canOpen(role, 'orders') && (document !== 'sheet' || canOpen(role, 'customers'));
}
