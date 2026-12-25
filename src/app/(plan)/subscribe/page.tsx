import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { contactLink, HowToSubscribe } from '@/components/subscription/HowToSubscribe';
import { PlanUseList } from '@/components/subscription/PlanUseList';
import { TrialTicket } from '@/components/subscription/TrialTicket';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { byPrice } from '@/domain/packs';
import { shopAccess } from '@/domain/subscription';
import { localName } from '@/i18n/text';
import { confirmFirst } from '@/server/auth/confirm-first';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession } from '@/server/auth/session';
import { planUse } from '@/server/limits';
import { contactOf, listPacks, packById, subscriptionSettings } from '@/server/subscription';
import { currentSeat } from '@/server/viewer';
import { signOutAction } from '@/app/(auth)/actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('subscription.page'))('title'), robots: { index: false, follow: false } };
}

/**
 * The shop's subscription (decisions 294 to 299 and 318): where a locked shop sends its people, and
 * where its owner sees the free days or paid time left, the shop's plan and how much of it is used,
 * and how to subscribe, on the plan the owner chooses; the rest of the team sees that only the
 * owner can. A shop Khayt's team paused goes to the shop choice, which says so.
 */
export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  await confirmFirst();
  if (!(await currentSession())) redirect('/sign-in');
  const seat = await currentSeat();
  if (!seat || seat.paused) redirect('/sign-in/shop');

  const now = new Date();
  const access = shopAccess(seat.plan, now);
  const owner = seat.role === 'owner';
  // The owner of a shop that pays sees how; the rest of the team and the demo shop see the ticket alone.
  const how = owner && access.state !== 'demo';
  const [t, shell, locale, settings, shops, search, use, shown] = await Promise.all([
    getTranslations('subscription'),
    getTranslations('shell'),
    getLocale(),
    subscriptionSettings(),
    listMemberships({ userId: seat.userId }, now),
    searchParams,
    how ? planUse(seat, now) : null,
    how ? listPacks('shown') : [],
  ]);
  const shop = localName(locale, seat.shopNameAr, seat.shopNameEn);
  const contact = contactOf(settings);
  const ask = contactLink(contact, t('how.questionsSubject', { shop }));
  // The shop's plan, and the plans it may choose: those shown, and its own while Khayt gives it (decision 314).
  const current = use?.packId ? await packById(use.packId) : null;
  const packs = current && !current.retired && !current.shown ? [...shown, current].sort(byPrice) : shown;
  const wanted = Array.isArray(search.plan) ? search.plan[0] : search.plan;

  const actions = (
    <div className="flex flex-wrap items-center gap-1">
      {access.open ? (
        <ButtonLink href="/" variant="secondary" size="sm">
          <Icon name="prev" size={16} className="rtl:-scale-x-100" />
          {t('page.back')}
        </ButtonLink>
      ) : (
        // The shop's menu, which has it, doesn't open while the shop is locked (decision 365).
        <ButtonLink href="/account" variant="quiet" size="sm" prefetch={false}>
          {shell('account')}
        </ButtonLink>
      )}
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
        <div className="flex flex-col gap-5 border-line bg-surface-2 px-7 pb-7 max-wide:border-b max-wide:px-4 max-wide:pb-5 wide:justify-center wide:border-e">
          {ticket}
          {current && use ? (
            <section aria-labelledby="your-plan" className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface px-5 py-4 max-wide:px-4">
              <h2 id="your-plan" className="m-0 text-[15px] font-bold">
                {t('setup.yourPlan', { plan: localName(locale, current.nameAr, current.nameEn) })}
              </h2>
              <PlanUseList limits={use.paid} counts={use.counts} sections={use.sections.paid} />
            </section>
          ) : null}
        </div>
        <div className="p-7 max-wide:px-4 max-wide:py-5">
          <HowToSubscribe
            shop={shop}
            settings={settings}
            contact={contact}
            open={access.open}
            packs={packs}
            counts={use?.counts ?? { pointsOfSale: 0, workshops: 0, team: 0, tablets: 0 }}
            using={use?.sections.using ?? []}
            current={current?.id ?? null}
            wanted={wanted ?? null}
          />
        </div>
      </div>
    </div>
  );
}
