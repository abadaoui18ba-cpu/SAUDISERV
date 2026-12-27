import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ToSendList } from '@/components/messages/ToSend';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { listMessagesToSend, TO_SEND_MAX } from '@/server/messages';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customerMessages.byHand'))('title') };
}

/**
 * Every message waiting for the shop to send it from its own WhatsApp (decision 342), the most
 * pressing first; the dashboard shows the first few. There is no such list while a provider sends them.
 */
export default async function MessagesToSendPage() {
  const viewer = await requireSection('dashboard');
  const [t, tn, messages] = await Promise.all([getTranslations('customerMessages.byHand'), getTranslations('nav.sections'), listMessagesToSend(viewer)]);
  if (!messages) redirect('/dashboard');
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          <ButtonLink href="/dashboard" size="sm">
            {tn('dashboard')}
            <Icon name="next" size={16} className="rtl:-scale-x-100" />
          </ButtonLink>
        }
      />
      <Card>
        <h2 id="to-send" className="sr-only">
          {t('title')}
        </h2>
        {messages.length ? <ToSendList messages={messages} labelledBy="to-send" /> : <p className="m-0 text-muted">{t('none')}</p>}
        {messages.length >= TO_SEND_MAX ? <p className="m-0 text-[12.5px] text-muted">{t('first', { count: TO_SEND_MAX })}</p> : null}
      </Card>
    </>
  );
}
