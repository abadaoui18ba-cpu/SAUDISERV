import { getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { shopAccess } from '@/domain/subscription';
import { formatDate, formatDateTime } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { planUse } from '@/server/limits';
import { packById } from '@/server/subscription';
import { currentSeat } from '@/server/viewer';
import { PlanUseList } from './PlanUseList';

/**
 * Setup's word on the subscription (decisions 299, 317 and 318): free days or paid time, until
 * when; the shop's plan and how much of it is used; the owner's way to subscribe or change plan.
 */
export async function PlanCard() {
  const seat = await currentSeat();
  if (!seat) return null;
  const now = new Date();
  const access = shopAccess(seat.plan, now);
  // A locked shop doesn't reach Setup: its people are sent to its subscription page.
  if (!access.open) return null;
  const [t, locale, use] = await Promise.all([getTranslations('subscription.setup'), getLocale(), access.state === 'demo' ? null : planUse(seat, now)]);
  const pack = use?.packId ? await packById(use.packId) : null;
  const line =
    access.state === 'trial'
      ? t('trial', { date: formatDateTime(access.endsAt, locale) })
      : access.state === 'paid'
        ? t('paid', { date: formatDate(access.endsAt, locale) })
        : t('demo');
  return (
    <Card title={t('title')}>
      <p className="m-0">{line}</p>
      {access.state === 'trial' ? <p className="m-0 text-[13.5px] text-muted">{t('trialFree')}</p> : null}
      {access.state === 'paid' && pack && use ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-bg px-4 py-3">
          <p className="m-0 font-semibold">{t('plan', { plan: localName(locale, pack.nameAr, pack.nameEn) })}</p>
          <PlanUseList limits={use.paid} counts={use.counts} sections={use.sections.paid} />
        </div>
      ) : null}
      {seat.role === 'owner' && access.state !== 'demo' ? (
        <ButtonLink href="/subscribe" variant="secondary" className="self-start">
          {t(access.state === 'paid' ? 'renew' : 'how')}
        </ButtonLink>
      ) : null}
    </Card>
  );
}
