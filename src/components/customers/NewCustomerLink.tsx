'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { newCustomerHref } from '@/domain/customer';

/** "New customer", above every customer screen: after a search, its form opens with the number or the name just typed. */
export function NewCustomerLink({ label }: { label: string }) {
  const typed = useSearchParams().get('q') ?? '';
  const onList = usePathname() === '/customers';
  return (
    <ButtonLink href={newCustomerHref(onList ? typed : '')} variant="primary">
      <Icon name="plus" />
      {label}
    </ButtonLink>
  );
}
