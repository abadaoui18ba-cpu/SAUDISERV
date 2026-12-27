import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ContactLine } from '@/components/brand/ContactLine';
import { GuideLink } from '@/components/guide/GuideLink';
import { TrialTicket } from '@/components/subscription/TrialTicket';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Panel } from '@/components/ui/Panel';
import { WELCOME_PATH } from '@/domain/accounts';
import { shopAccess, trialLength } from '@/domain/subscription';
import { isolate, localName } from '@/i18n/text';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSeat } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('subscription.welcome'))('meta'), robots: { index: false, follow: false } };
}

/**
 * A new shop's first page (decision 300), once its account is made and its address confirmed: the
 * trial ticket with its clock and the first steps, then the shop. Only for the owner, during the
 * free days: anyone else, or later, goes to the shop.
 */
export default async function WelcomePage() {
  await confirmFirst(WELCOME_PATH);
  const seat = await currentSeat();
  const now = new Date();
  const access = seat ? shopAccess(seat.plan, now) : null;
  if (!seat || seat.paused || seat.role !== 'owner' || access?.state !== 'trial') redirect('/');

  const [t, locale] = await Promise.all([getTranslations('subscription.welcome'), getLocale()]);
  const name = localName(locale, seat.nameAr, seat.nameEn).trim().split(/\s+/)[0] ?? '';
  const shop = localName(locale, seat.shopNameAr, seat.shopNameEn);
  return (
    <div className="mx-auto w-full max-w-[720px]">
      <Panel title={t('title')} lead={t('hello', { name: isolate(name), days: trialLength(access.startsAt, access.endsAt) })}>
        <TrialTicket shop={shop} access={access} steps now={now} />
        <p className="m-0 text-[14px] text-muted">{t('lead')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink href="/" variant="primary">
            {t('open')}
            <Icon name="next" className="rtl:-scale-x-100" />
          </ButtonLink>
          <ButtonLink href="/subscribe#how" variant="secondary">
            {t('how')}
          </ButtonLink>
        </div>
        <GuideLink says="setUp" chapter="shop" className="self-start" />
        <ContactLine about="shop" shop={shop} />
      </Panel>
    </div>
  );
}
