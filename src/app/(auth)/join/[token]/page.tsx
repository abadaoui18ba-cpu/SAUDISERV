import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { GoogleButton, OrLine } from '@/components/auth/GoogleButton';
import { AUTH_LINK } from '@/components/auth/links';
import { EmailField } from '@/components/auth/SignUpForm';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton, TextField } from '@/components/forms/fields';
import { buttonClass } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Panel } from '@/components/ui/Panel';
import { accountName, INVITE_DAYS, PASSWORD } from '@/domain/accounts';
import { NAME_MAX } from '@/domain/shop';
import { localName, ltr } from '@/i18n/text';
import { googleConfigured } from '@/server/auth/google';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { invitationByToken } from '@/server/team';
import { joinAction, joinSignUpAction, signOutAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  // A private link: never in a search engine (and its address goes to no other site: next.config.ts).
  return { title: (await getTranslations('auth.join'))('metaTitle'), robots: { index: false, follow: false } };
}

const GOOGLE_REFUSALS = ['failed', 'cancelled', 'unverified', 'taken'] as const;

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ google?: string | string[] }> };

/**
 * An invitation link (decision 257): the shop, the role and the name it was made for. Signed in,
 * the person joins with that account (or signs out to use another); signed out, they make an
 * account here, with Google, or sign in and come back.
 */
export default async function JoinPage({ params, searchParams }: Props) {
  const [{ token }, search, t, locale] = await Promise.all([params, searchParams, getTranslations(), getLocale()]);
  const [invitation, session] = await Promise.all([invitationByToken(token), currentSession()]);
  // An account that must confirm its address first comes back here once it has.
  if (!session) await confirmFirst(`/join/${token}`);

  if (!invitation) {
    return (
      <Panel title={t('auth.join.closedTitle')} lead={t('auth.join.closed', { days: INVITE_DAYS })}>
        <div className="border-t border-line pt-4">
          <Link href={session ? '/sign-in/shop' : '/sign-in'} className={AUTH_LINK}>
            {session ? t('auth.join.openShops') : t('auth.signIn.title')}
          </Link>
        </div>
      </Panel>
    );
  }

  // The token has the form invitationByToken checks, so the page's own address is safe to reuse.
  const page = `/join/${token}`;
  const shop = localName(locale, invitation.shopNameAr, invitation.shopNameEn);
  const name = localName(locale, invitation.nameAr, invitation.nameEn);
  const intro = (
    <p className="m-0 rounded-[10px] bg-surface-2 px-4 py-3 font-semibold">{t('auth.join.forName', { name })}</p>
  );

  if (session) {
    return (
      <Panel title={t('auth.join.title', { shop })} lead={t('auth.join.lead', { shop, role: t(`roles.${invitation.role}`) })}>
        {intro}
        <ActionForm action={joinAction} className="flex flex-col items-start gap-3">
          <input type="hidden" name="token" value={token} />
          <p className="m-0">{t('auth.join.signedInAs', { account: ltr(accountName(session)) })}</p>
          <SubmitButton>{t('auth.join.join')}</SubmitButton>
          <FormMessage />
        </ActionForm>
        <form action={signOutAction} className="flex flex-wrap items-center gap-1 border-t border-line pt-4">
          <input type="hidden" name="next" value={page} />
          <span className="text-[12.5px] text-muted">{t('auth.join.notYou')}</span>
          <button type="submit" className={buttonClass('quiet', 'sm')}>
            {t('shell.signOut')}
          </button>
        </form>
      </Panel>
    );
  }

  const refused = GOOGLE_REFUSALS.find((r) => r === search.google);
  return (
    <Panel title={t('auth.join.title', { shop })} lead={t('auth.join.lead', { shop, role: t(`roles.${invitation.role}`) })}>
      {intro}
      {refused ? (
        <Note tone="bad">
          <span role="alert">{t(`auth.google.${refused}`)}</span>
        </Note>
      ) : null}
      <section aria-labelledby="join-create" className="flex flex-col gap-4">
        <h2 id="join-create" className="m-0 text-[17px] font-semibold">
          {t('auth.join.create')}
        </h2>
        <ActionForm action={joinSignUpAction} className="flex flex-col gap-4">
          <input type="hidden" name="token" value={token} />
          <TextField name="name" label={t('auth.signUp.name')} maxLength={NAME_MAX} autoComplete="name" defaultValue={name} />
          <EmailField label={t('auth.signUp.email')} />
          <PasswordField
            name="password"
            label={t('auth.signUp.password')}
            hint={t('auth.signUp.passwordHint', { min: PASSWORD.min })}
            autoComplete="new-password"
          />
          <FormMessage />
          <SubmitButton className="self-start">{t('auth.join.submit')}</SubmitButton>
        </ActionForm>
        {googleConfigured() ? (
          <>
            <OrLine label={t('auth.signIn.or')} />
            <GoogleButton label={t('auth.google.button')} next={page} />
          </>
        ) : null}
      </section>
      <div className="flex flex-wrap items-center gap-x-1 border-t border-line pt-4">
        <span className="text-muted">{t('auth.join.haveAccount')}</span>
        <Link href={`/sign-in?${new URLSearchParams({ next: page }).toString()}`} className={AUTH_LINK}>
          {t('auth.join.signIn')}
        </Link>
      </div>
    </Panel>
  );
}
