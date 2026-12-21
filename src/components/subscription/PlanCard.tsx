import { getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { shopAccess } from '@/domain/subscription';
import { formatDate, formatDateTime } from '@/i18n/format';
import { currentSeat } from '@/server/viewer';

/** Setup's word on the subscription (decision 299): free days or paid time, until when; the owner's way to subscribe. */
export async function PlanCard() {
  const seat = await currentSeat();
  if (!seat) return null;
  const now = new Date();
  const access = shopAccess(seat.plan, now);
  // A locked shop doesn't reach Setup: its people are sent to its subscription page.
  if (!access.open) return null;
  const [t, locale] = await Promise.all([getTranslations('subscription.setup'), getLocale()]);
  const line =
    access.state === 'trial'
      ? t('trial', { date: formatDateTime(access.endsAt, locale) })
      : access.state === 'paid'
        ? t('paid', { date: formatDate(access.endsAt, locale) })
        : t('demo');
  return (
    <Card title={t('title')}>
      <p className="m-0">{line}</p>
      {seat.role === 'owner' && access.state !== 'demo' ? (
        <ButtonLink href="/subscribe" variant="secondary" className="self-start">
          {t(access.state === 'paid' ? 'renew' : 'how')}
        </ButtonLink>
      ) : null}
    </Card>
  );
}
