import { useTranslations } from 'next-intl';

/** An order's customer by name: whoever bought at the counter without giving one is the shop's cash customer, and a name that isn't there any more was deleted at their request. */
export function CustomerName({ name, walkIn }: { name: string | null; walkIn: boolean }) {
  const t = useTranslations('sale');
  if (walkIn) return t('cashCustomer');
  return name === null ? <span className="text-muted">{t('deletedCustomer')}</span> : <bdi>{name}</bdi>;
}
