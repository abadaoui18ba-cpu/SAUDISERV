import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DoneNote, EventList, MobileLinks } from '@/components/admin/parts';
import { contactOf, doneOf, personLabel } from '@/components/admin/text';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { deviceLabel } from '@/components/leads/text';
import { ButtonLink } from '@/components/ui/Button';
import { BackLink } from '@/components/ui/BackLink';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatDate, formatDateTime } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { accountDetail } from '@/server/admin/accounts';
import { adminEvents } from '@/server/admin/activity';
import { requireAdmin } from '@/server/admins';
import { accountAction } from '../../actions';

/** What the account's page shows of Khayt's record; the rest is on the activity page. */
const EVENTS = 20;

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.accounts'))('title') };
}

/** One action on the account: its button, what it does, and the server's answer under it. */
function ActionRow({ userId, intent, label, hint, variant = 'secondary' }: { userId: string; intent: string; label: string; hint: string; variant?: 'primary' | 'secondary' | 'danger' }) {
  return (
    <ActionForm action={accountAction} className="flex flex-col gap-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <SubmitButton variant={variant} size="sm" name="intent" value={intent}>
          {label}
        </SubmitButton>
        <p className="m-0 min-w-0 flex-[1_1_220px] text-[12.5px] text-muted">{hint}</p>
      </div>
      <FormMessage />
    </ActionForm>
  );
}

/**
 * One account in the console (decisions 282 and 283): who it is, how it signs in, its shops and
 * where it is signed in; what Khayt's team can do for it (sign it out everywhere, confirm its
 * address, email it a password link, turn it off or on); and what the team did to it. Nothing for
 * an admin's account, the admin's own included: the admins are managed on the server.
 */
export default async function AdminAccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: Param; confirm?: Param }> }) {
  const admin = await requireAdmin();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const detail = await accountDetail(id);
  if (!detail) notFound();
  const { account, sessions, actions } = detail;
  const [t, leads, root, locale, events] = await Promise.all([
    getTranslations('admin'),
    getTranslations('leads'),
    getTranslations(),
    getLocale(),
    adminEvents({ userId: account.id, size: EVENTS }),
  ]);
  const self = account.id === admin.userId;
  const contact = contactOf(account);
  // The number it signs in with, or else the one its owner gave for their shop; both when they differ.
  const number = account.mobile ?? account.shopMobile;
  const shopNumber = account.shopMobile !== number ? account.shopMobile : null;
  const help = (['signOut', 'confirm', 'passwordEmail'] as const).filter((a) => actions.includes(a));
  const confirmOff = one(search.confirm) === 'off' && actions.includes('disable');
  const ways = [account.hasPassword ? t('account.password') : null, account.google ? t('account.google') : null, account.mobile ? t('account.code') : null].filter(
    (w): w is string => w !== null,
  );

  return (
    <>
      <BackLink href="/admin/accounts" label={t('account.back')} />
      <PageHeader
        title={personLabel(account)}
        subtitle={account.name?.trim() && contact ? contact : undefined}
        actions={
          account.admin || account.disabledAt || (account.email && !account.emailVerifiedAt) ? (
            <div className="flex flex-wrap gap-1.5 pb-1">
              {account.admin ? <Chip tone="dark">{t('accounts.chips.admin')}</Chip> : null}
              {account.disabledAt ? <Chip tone="bad">{t('accounts.chips.off')}</Chip> : null}
              {account.email && !account.emailVerifiedAt ? <Chip tone="late">{t('accounts.chips.unconfirmed')}</Chip> : null}
            </div>
          ) : undefined
        }
      />
      <DoneNote done={doneOf(one(search.done))} />

      {account.disabledAt ? (
        <Note tone="bad" icon="alert">
          <div className="flex flex-col gap-2">
            <p className="m-0">{t('account.offNote', { date: formatDate(account.disabledAt, locale) })}</p>
            {actions.includes('enable') ? (
              <ActionForm action={accountAction} className="flex flex-col items-start gap-2">
                <input type="hidden" name="userId" value={account.id} />
                <FormMessage />
                <SubmitButton name="intent" value="enable">
                  {t('account.enable')}
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        </Note>
      ) : null}
      {account.admin ? (
        <Note tone="info" icon="user">
          {self ? `${t('account.selfNote')} ` : null}
          {t('account.adminNote')}
        </Note>
      ) : null}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] items-start gap-4">
        <Card title={t('account.facts')} titleId="admin-account-facts">
          <DefinitionList
            items={[
              { key: 'name', term: t('account.name'), value: account.name?.trim() ? <bdi>{account.name}</bdi> : '—' },
              {
                key: 'email',
                term: t('account.email'),
                value: account.email ? (
                  <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                    <span className="[overflow-wrap:anywhere]">{ltr(account.email)}</span>
                    <Chip tone={account.emailVerifiedAt ? 'good' : 'late'}>{account.emailVerifiedAt ? t('account.confirmed') : t('account.notConfirmed')}</Chip>
                  </span>
                ) : (
                  '—'
                ),
              },
              { key: 'mobile', term: t('account.mobile'), value: number ? <MobileLinks mobile={number} className="justify-end" /> : '—' },
              ...(shopNumber ? [{ key: 'shopMobile', term: t('account.shopMobile'), value: <MobileLinks mobile={shopNumber} className="justify-end" /> }] : []),
              { key: 'ways', term: t('account.signsIn'), value: ways.length ? ways.join(' · ') : '—' },
              { key: 'made', term: t('account.made'), value: formatDate(account.createdAt, locale) },
              { key: 'last', term: t('account.lastSignIn'), value: account.lastSignInAt ? formatDateTime(account.lastSignInAt, locale) : t('common.never') },
            ]}
          />
        </Card>

        <Card title={t('account.shops')} titleId="admin-account-shops">
          {account.places.length === 0 ? (
            <p className="m-0 text-muted">{t('account.noShops')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {account.places.map((p) => (
                <li key={p.shopId} className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line py-2 first:pt-0 last:border-b-0 last:pb-0">
                  <Link href={`/admin/shops/${p.shopId}`} prefetch={false} className={`font-semibold underline underline-offset-[3px] ${p.active ? 'text-info' : 'text-muted'}`}>
                    <bdi>{localName(locale, p.nameAr, p.nameEn)}</bdi>
                  </Link>
                  <span className="text-[12.5px] text-muted">{root(`roles.${p.role}`)}</span>
                  {p.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
                  {p.active ? null : <Chip>{t('account.removed')}</Chip>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={t('account.sessions')} titleId="admin-account-sessions">
        {sessions.length === 0 ? (
          <p className="m-0 text-muted">{t('account.noSessions')}</p>
        ) : (
          <div role="region" aria-label={t('account.sessionsLabel')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
            <table className="k-table min-w-0">
              <thead>
                <tr>
                  <th scope="col">{t('account.device')}</th>
                  <th scope="col">{t('account.signedInAt')}</th>
                  <th scope="col">{t('account.lastUsed')}</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.device ? deviceLabel(s.device, leads) : t('account.unknownDevice')}</th>
                    <td className="whitespace-nowrap">{formatDateTime(s.signedInAt, locale)}</td>
                    <td className="whitespace-nowrap">{formatDateTime(s.lastSeenAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {help.length ? (
        <Card title={t('account.help')} titleId="admin-account-help">
          <div className="flex flex-col gap-3">
            {help.map((a) => (
              <ActionRow key={a} userId={account.id} intent={a} label={t(`account.${a}`)} hint={t(`account.${a}Hint`)} />
            ))}
          </div>
        </Card>
      ) : null}

      {actions.includes('disable') ? (
        <Card id="off" title={t('account.disable')} titleId="admin-account-off">
          <p className="m-0 text-[13px] text-muted">{t('account.disableHint')}</p>
          {confirmOff ? (
            <ActionForm action={accountAction} className="flex flex-col gap-3 rounded-[10px] bg-surface-2 p-3">
              <input type="hidden" name="userId" value={account.id} />
              <p className="m-0 font-semibold">{t('account.disableConfirm')}</p>
              <FormMessage />
              <div className="flex flex-wrap gap-2">
                <SubmitButton variant="danger" name="intent" value="disable">
                  {t('account.disableYes')}
                </SubmitButton>
                <ButtonLink href={`/admin/accounts/${account.id}#off`} scroll={false}>
                  {t('account.cancel')}
                </ButtonLink>
              </div>
            </ActionForm>
          ) : (
            <div>
              <ButtonLink href={`/admin/accounts/${account.id}?confirm=off#off`} scroll={false} variant="danger">
                {t('account.disable')}
              </ButtonLink>
            </div>
          )}
        </Card>
      ) : null}

      {!account.admin && actions.length === 0 ? <p className="m-0 text-muted">{t('account.noActions')}</p> : null}

      <Card
        title={t('account.activity')}
        titleId="admin-account-activity"
        actions={
          events.more ? (
            <Link href={`/admin/activity?account=${account.id}`} prefetch={false} className="text-[13px] font-semibold text-info underline underline-offset-[3px]">
              {t('overview.help.all')}
            </Link>
          ) : null
        }
      >
        <EventList rows={events.rows} label={t('account.activity')} />
      </Card>
    </>
  );
}
