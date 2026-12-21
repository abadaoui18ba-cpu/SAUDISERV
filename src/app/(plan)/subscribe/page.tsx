import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { contactLink, HowToSubscribe } from '@/components/subscription/HowToSubscribe';
import { TrialTicket } from '@/components/subscription/TrialTicket';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { shopAccess } from '@/domain/subscription';
import { localName } from '@/i18n/text';
import { confirmFirst } from '@/server/auth/confirm-first';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession } from '@/server/auth/session';
import { contactOf, subscriptionSettings } from '@/server/subscription';
import { currentSeat } from '@/server/viewer';
import { signOutAction } from '@/app/(auth)/actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('subscription.page'))('title'), robots: { index: false, follow: false } };
}

/**
 * The shop's subscription (decisions 294 to 299): where a locked shop sends its people, and where
 * its owner sees the free days or paid time left. The owner sees how to subscribe; the rest of the
 * team, that only the owner can. A shop Khayt's team paused goes to the shop choice, which says so.
 */
export default async function SubscribePage() {
  await confirmFirst();
  if (!(await currentSession())) redirect('/sign-in');
  const seat = await currentSeat();
  if (!seat || seat.paused) redirect('/sign-in/shop');

  const now = new Date();
  const access = shopAccess(seat.plan, now);
  const [t, shell, locale, settings, shops] = await Promise.all([
    getTranslations('subscription'),
    getTranslations('shell'),
    getLocale(),
    subscriptionSettings(),
    listMemberships({ userId: seat.userId }, now),
  ]);
  const shop = localName(locale, seat.shopNameAr, seat.shopNameEn);
  const owner = seat.role === 'owner';
  const contact = contactOf(settings);
  const ask = contactLink(contact, t('how.questionsSubject', { shop }));
  // The owner of a shop that pays sees how; the rest of the team and the demo shop see the ticket alone.
  const how = owner && access.state !== 'demo';

  const actions = (
    <div className="flex flex-wrap items-center gap-1">
      {access.open ? (
        <ButtonLink href="/" variant="secondary" size="sm">
          <Icon name="prev" size={16} className="rtl:-scale-x-100" />
          {t('page.back')}
        </ButtonLink>
      ) : null}
      {shops.length > 1 ? (
        <ButtonLink href="/sign-in/shop" variant="quiet" size="sm">
          {t('page.otherShops')}
        </ButtonLink>
      ) : null}
      <form action={signOutAction}>
        <button type="submit" className={buttonClass('quiet', 'sm')}>
          {shell('signOut')}
        </button>
      </form>
    </div>
  );
  const header = (
    <div className="k-title flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <h1 className="m-0 text-[28px] leading-tight font-semibold max-wide:text-2xl">{t('page.title')}</h1>
      {actions}
    </div>
  );
  const ticket = (
    <TrialTicket shop={shop} access={access} owner={owner} raised={how} now={now}>
      {owner && (how || ask) ? (
        <div className="flex flex-wrap gap-2">
          {/* On a wide screen the steps are beside the ticket: no need to jump to them. */}
          {how ? (
            <a href="#how" className={buttonClass('primary', 'md', 'wide:hidden')}>
              {t('how.title')}
            </a>
          ) : null}
          {ask ? (
            <a href={ask} className={buttonClass('secondary')}>
              {t('how.contact')}
            </a>
          ) : null}
        </div>
      ) : null}
    </TrialTicket>
  );

  if (!how) {
    return (
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-5">
        {header}
        <div className="rounded-card border border-line bg-surface px-6 pb-6 max-wide:px-4 max-wide:pb-4">{ticket}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {header}
      {/* One card in two panes: the shop's ticket on a tinted pane, and the three steps beside it. */}
      <div className="grid overflow-clip rounded-card border border-line bg-surface wide:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="border-line bg-surface-2 px-7 pb-7 max-wide:border-b max-wide:px-4 max-wide:pb-5 wide:flex wide:flex-col wide:justify-center wide:border-e">{ticket}</div>
        <div className="p-7 max-wide:px-4 max-wide:py-5">
          <HowToSubscribe shop={shop} settings={settings} contact={contact} open={access.open} />
        </div>
      </div>
    </div>
  );
}
