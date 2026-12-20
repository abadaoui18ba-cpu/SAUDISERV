import { canOpen, type Role } from '@/domain/roles';

export type OrderDocument = 'tag' | 'sheet';

/** The tag goes with the order; the workshop sheet carries measurements, so only for those who open customers. */
export function canPrint(role: Role, document: OrderDocument): boolean {
  return canOpen(role, 'orders') && (document === 'tag' || canOpen(role, 'customers'));
}
