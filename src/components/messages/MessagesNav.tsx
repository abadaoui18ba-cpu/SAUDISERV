import { getTranslations } from 'next-intl/server';
import { Chip } from '@/components/ui/Chip';
import { SegLinks } from '@/components/ui/SegLinks';

/** Setup's customer messages: the messages themselves (with the offers, once something sends them), and the outbox of what went. */
export async function MessagesNav({ current, failed, byHand }: { current: 'templates' | 'outbox'; failed: number; byHand: boolean }) {
  const [t, tm] = await Promise.all([getTranslations('customerMessages.nav'), getTranslations('customerMessages.byHand')]);
  return (
    <SegLinks
      label={t('label')}
      items={[
        { key: 'templates', href: '/settings/messages', label: byHand ? tm('nav') : t('templates'), current: current === 'templates' },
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
