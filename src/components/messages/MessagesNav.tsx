import { getTranslations } from 'next-intl/server';
import { Chip } from '@/components/ui/Chip';
import { SegLinks } from '@/components/ui/SegLinks';

/** Setup's customer messages: the messages themselves, and the outbox of what went. */
export async function MessagesNav({ current, failed }: { current: 'templates' | 'outbox'; failed: number }) {
  const t = await getTranslations('customerMessages.nav');
  return (
    <SegLinks
      label={t('label')}
      items={[
        { key: 'templates', href: '/settings/messages', label: t('templates'), current: current === 'templates' },
        {
          key: 'outbox',
          href: '/settings/messages/outbox',
          label: (
            <>
              {t('outbox')}
              {failed ? <Chip tone="bad">{t('failed', { count: failed })}</Chip> : null}
            </>
          ),
          current: current === 'outbox',
        },
      ]}
    />
  );
}
