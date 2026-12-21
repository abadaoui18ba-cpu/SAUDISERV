import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { planNotice, shopAccess } from '@/domain/subscription';
import { currentSeat } from '@/server/viewer';

/**
 * The owner's bar above every page (decision 299): how long the free trial has left, or the paid
 * time in its last 7 days, with the way to subscribe. Amber in the last day. The rest of the team
 * doesn't see it: only the owner subscribes.
 */
export async function PlanBar() {
  const seat = await currentSeat();
  if (!seat || seat.role !== 'owner') return null;
  const now = new Date();
  const notice = planNotice(shopAccess(seat.plan, now), now);
  if (!notice) return null;

  const t = await getTranslations('subscription.banner');
  const time = t(notice.remaining.unit, { count: notice.remaining.count });
  return (
    <aside
      aria-label={t('label')}
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-5 py-2 text-[14px] max-wide:px-4 ${
        notice.urgent ? 'border-late/30 bg-late-bg text-ink' : 'border-line bg-surface-2 text-ink'
      }`}
    >
      <Icon name={notice.urgent ? 'alert' : 'spark'} size={16} className={`flex-none ${notice.urgent ? 'text-late' : 'text-tape-text'}`} />
      <span className="min-w-0 flex-1 font-semibold">{t(notice.kind, { time })}</span>
      <ButtonLink href="/subscribe" size="sm" variant={notice.urgent ? 'primary' : 'secondary'}>
        {t(notice.kind === 'trial' ? 'subscribe' : 'renewNow')}
      </ButtonLink>
    </aside>
  );
}
