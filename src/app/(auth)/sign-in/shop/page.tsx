import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Panel } from '@/components/ui/Panel';
import { formatSaudiMobile } from '@/domain/phone';
import { localName, ltr } from '@/i18n/text';
import { currentAdmin } from '@/server/admins';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession } from '@/server/auth/session';
import { acceptInvitationAction, chooseShopAction, declineInvitationAction, signOutAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.shops'))('title') };
}

/** After the code: the person's shops, the invitations to their number, or a new shop. */
export default async function ChooseShopPage() {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const [memberships, admin] = await Promise.all([listMemberships({ userId: session.userId, mobile: session.mobile }), currentAdmin()]);
  const shops = memberships.filter((m) => m.status === 'member');
  const invitations = memberships.filter((m) => m.status === 'invited');

  return (
    <Panel title={t('auth.shops.title')} lead={t('auth.shops.lead', { mobile: ltr(formatSaudiMobile(session.mobile)) })}>
      {shops.length > 0 ? (
        <section aria-labelledby="your-shops" className="flex flex-col gap-2">
          <h2 id="your-shops" className="k-sec m-0 text-[15px] font-bold">
            {t('auth.shops.yours')}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {shops.map((shop) => (
              <li key={shop.tenantId}>
                <form action={chooseShopAction}>
                  <input type="hidden" name="tenantId" value={shop.tenantId} />
                  <button
                    type="submit"
                    aria-current={shop.tenantId === session.activeTenantId ? 'true' : undefined}
                    className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[10px] border border-line bg-surface px-4 text-start text-ink hover:bg-surface-2 aria-[current=true]:border-ink"
                  >
                    <Icon name="store" size={20} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{localName(locale, shop.shopNameAr, shop.shopNameEn)}</span>
                      <span className="text-[12.5px] text-muted">{t(`roles.${shop.role}`)}</span>
                    </span>
                    {shop.isDemo ? <Chip>{t('shell.demoShop')}</Chip> : null}
                    <span className="font-semibold">{t('auth.shops.open')}</span>
                    <Icon name="next" className="text-muted rtl:-scale-x-100" />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {invitations.length > 0 ? (
        <section aria-labelledby="invitations" className="flex flex-col gap-2">
          <h2 id="invitations" className="k-sec m-0 text-[15px] font-bold">
            {t('auth.shops.invitations')}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {invitations.map((inv) => (
              <li key={inv.staffId} className="flex flex-col gap-3 rounded-[10px] border border-line p-4">
                <div className="flex flex-col">
                  <span className="font-semibold">{localName(locale, inv.shopNameAr, inv.shopNameEn)}</span>
                  <span className="text-[12.5px] text-muted">{t('auth.shops.invitedAs', { role: t(`roles.${inv.role}`) })}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionForm action={acceptInvitationAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="tenantId" value={inv.tenantId} />
                    <input type="hidden" name="staffId" value={inv.staffId} />
                    <SubmitButton>{t('auth.shops.join')}</SubmitButton>
                    <FormMessage />
                  </ActionForm>
                  <form action={declineInvitationAction}>
                    <input type="hidden" name="tenantId" value={inv.tenantId} />
                    <input type="hidden" name="staffId" value={inv.staffId} />
                    <button type="submit" className={buttonClass('secondary')}>
                      {t('auth.shops.decline')}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {memberships.length === 0 ? <p className="m-0 rounded-[10px] bg-surface-2 p-4">{t('auth.shops.none')}</p> : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <ButtonLink href="/sign-up" variant={memberships.length === 0 ? 'primary' : 'secondary'}>
          <Icon name="plus" />
          {t('auth.shops.create')}
        </ButtonLink>
        {admin ? (
          // Khayt's own team only (pnpm admin).
          <ButtonLink href="/admin/leads" prefetch={false}>
            {t('leads.link')}
          </ButtonLink>
        ) : null}
        <form action={signOutAction} className="ms-auto flex items-center gap-1">
          <span className="text-[12.5px] text-muted">{t('auth.shops.notYou')}</span>
          <button type="submit" className={buttonClass('quiet', 'sm')}>
            {t('shell.signOut')}
          </button>
        </form>
      </div>
    </Panel>
  );
}
