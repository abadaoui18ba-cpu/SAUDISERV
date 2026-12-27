import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { signOutAction, signOutOthersAction } from '@/app/(auth)/actions';
import { savePreferencesAction } from '@/app/actions/preferences';
import { RadioCards, SubmitButton } from '@/components/forms/fields';
import { PasswordCard } from './PasswordCard';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatSaudiMobile } from '@/domain/phone';
import { isTheme, THEME_COOKIE } from '@/i18n/config';
import { localName, ltr } from '@/i18n/text';
import { currentAdmin } from '@/server/admins';
import { accountDetails, isFresh } from '@/server/auth/accounts';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession, otherSessionCount } from '@/server/auth/session';
import { currentSeat, getViewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('account'))('title') };
}

/**
 * The person's own account: how they sign in and their password, language and theme, shops, sign out
 * here or on the other devices. It opens whatever the state of their shop (decision 365).
 */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ others?: string | string[] }> }) {
  const session = await currentSession();
  if (!session) {
    await confirmFirst();
    redirect('/sign-in');
  }
  const [t, locale, jar, viewer, seat, search] = await Promise.all([getTranslations(), getLocale(), cookies(), getViewer(), currentSeat(), searchParams]);
  const themeCookie = jar.get(THEME_COOKIE)?.value;
  const theme = isTheme(themeCookie) ? themeCookie : 'system';
  const [others, admin, account] = await Promise.all([otherSessionCount(session), currentAdmin(), accountDetails(session.userId)]);

  return (
    <>
      {/* Without the shop's menu around it, a way back to what the person came from. */}
      {viewer ? null : <BackLink href={seat && !seat.paused ? '/subscribe' : '/sign-in/shop'} label={t('account.back')} />}
      <PageHeader title={t('account.title')} subtitle={t('account.lead')} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start gap-4">
        <Card title={t('account.details')} titleId="account-details">
          <DefinitionList
            items={[
              ...(account.name ? [{ key: 'name', term: t('team.name'), value: account.name }] : []),
              ...(account.email ? [{ key: 'email', term: t('account.email'), value: <bdi dir="ltr">{account.email}</bdi> }] : []),
              ...(account.mobile ? [{ key: 'mobile', term: t('account.mobile'), value: ltr(formatSaudiMobile(account.mobile)) }] : []),
              ...(account.google ? [{ key: 'google', term: t('account.google'), value: t('account.googleLinked') }] : []),
            ]}
          />
          <p className="m-0 text-[12.5px] text-muted">{t('account.signInHint')}</p>
        </Card>

        <Card title={t('account.password.title')} titleId="password">
          <PasswordCard account={account} fresh={isFresh(session.signedInAt)} />
        </Card>

        <Card title={t('account.shops')}>
          {seat ? (
            <DefinitionList
              items={[
                {
                  term: t('account.currentShop'),
                  value: (
                    <span className="inline-flex flex-wrap items-center justify-end gap-2">
                      {localName(locale, seat.shopNameAr, seat.shopNameEn)}
                      {seat.plan.isDemo ? <Chip>{t('shell.demoShop')}</Chip> : null}
                      {seat.paused ? <Chip tone="late">{t('account.shopPaused')}</Chip> : viewer ? null : <Chip tone="bad">{t('account.shopLocked')}</Chip>}
                    </span>
                  ),
                },
                { term: t('team.role'), value: t(`roles.${seat.role}`) },
              ]}
            />
          ) : (
            <p className="m-0 text-muted">{t('account.noShop')}</p>
          )}
          <ButtonLink href="/sign-in/shop" className="self-start">
            <Icon name="store" size={16} />
            {t('account.switchShop')}
          </ButtonLink>
        </Card>

        {admin ? (
          // Khayt's own team only (pnpm admin).
          <Card title={t('leads.team')}>
            <ButtonLink href="/admin" prefetch={false} className="self-start">
              {t('admin.link')}
            </ButtonLink>
          </Card>
        ) : null}

        <Card title={`${t('account.language')} · ${t('account.theme')}`}>
          <form action={savePreferencesAction} className="flex flex-col gap-4">
            <RadioCards
              name="locale"
              legend={t('account.language')}
              defaultValue={locale}
              options={[
                { value: 'ar', label: 'العربية', lang: 'ar' },
                { value: 'en', label: 'English', lang: 'en' },
              ]}
            />
            <RadioCards
              name="theme"
              legend={t('account.theme')}
              defaultValue={theme}
              options={[
                { value: 'light', label: t('account.themes.light') },
                { value: 'dark', label: t('account.themes.dark') },
                { value: 'system', label: t('account.themes.system') },
              ]}
            />
            <SubmitButton className="self-start">{t('forms.save')}</SubmitButton>
          </form>
        </Card>

        <Card title={t('shell.signOut')}>
          <p className="m-0 text-muted">{t('account.signOutHint')}</p>
          <form action={signOutAction}>
            <button type="submit" className={buttonClass('danger')}>
              <Icon name="exit" size={16} />
              {t('shell.signOut')}
            </button>
          </form>
        </Card>

        <Card title={t('account.others.title')} titleId="other-devices">
          {search.others === 'out' ? (
            <Note tone="good" icon="check">
              <span role="status">{t('account.others.done')}</span>
            </Note>
          ) : null}
          <p className="m-0 text-muted" data-testid="other-devices">
            {others ? t('account.others.count', { count: others }) : t('account.others.none')}
          </p>
          {others ? (
            <form action={signOutOthersAction}>
              <button type="submit" className={buttonClass('danger')}>
                <Icon name="exit" size={16} />
                {t('account.others.signOut')}
              </button>
            </form>
          ) : null}
        </Card>
      </div>
    </>
  );
}
