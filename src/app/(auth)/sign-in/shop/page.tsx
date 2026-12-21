import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Panel } from '@/components/ui/Panel';
import { accountName } from '@/domain/accounts';
import { localName, ltr } from '@/i18n/text';
import { currentAdmin } from '@/server/admins';
import { listMemberships } from '@/server/auth/memberships';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { env } from '@/server/env';
import { chooseShopAction, signOutAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.shops'))('title') };
}

/**
 * After signing in: the person's shops, or a new one. A person joins a shop with an invitation link
 * (/join). A shop Khayt's team paused is shown, saying so, but doesn't open (decision 281). A locked
 * shop says so, and opens on its subscription page (decision 294).
 */
export default async function ChooseShopPage() {
  const session = await currentSession();
  if (!session) {
    await confirmFirst();
    redirect('/sign-in');
  }
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const [shops, admin] = await Promise.all([listMemberships({ userId: session.userId }), currentAdmin()]);
  const support = env().SUPPORT_EMAIL;

  return (
    <Panel title={t('auth.shops.title')} lead={t('auth.shops.lead', { account: ltr(accountName(session)) })}>
      {shops.length > 0 ? (
        <section aria-labelledby="your-shops" className="flex flex-col gap-2">
          <h2 id="your-shops" className="k-sec m-0 text-[15px] font-bold">
            {t('auth.shops.yours')}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {shops.map((shop) =>
              shop.paused ? (
                <li key={shop.tenantId} className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface-2 p-4">
                  <div className="flex items-center gap-3">
                    <Icon name="store" size={20} className="text-muted" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{localName(locale, shop.shopNameAr, shop.shopNameEn)}</span>
                      <span className="text-[12.5px] text-muted">{t(`roles.${shop.role}`)}</span>
                    </span>
                    <Chip tone="late">{t('auth.shops.paused')}</Chip>
                  </div>
                  <p className="m-0 text-[13.5px]">{t('auth.shops.pausedNote')}</p>
                  {support ? (
                    <p className="m-0 text-[13.5px]">
                      {t('auth.shops.pausedWrite')}{' '}
                      <a href={`mailto:${support}`} dir="ltr" className="font-semibold text-ink underline underline-offset-4 hover:no-underline">
                        {support}
                      </a>
                    </p>
                  ) : null}
                </li>
              ) : (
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
                    {shop.locked ? <Chip tone="bad">{t('auth.shops.locked')}</Chip> : null}
                    <span className="font-semibold">{t('auth.shops.open')}</span>
                    <Icon name="next" className="text-muted rtl:-scale-x-100" />
                  </button>
                </form>
              </li>
              ),
            )}
          </ul>
        </section>
      ) : null}

      {shops.length === 0 ? <p className="m-0 rounded-[10px] bg-surface-2 p-4">{t('auth.shops.none')}</p> : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <ButtonLink href="/sign-up" variant={shops.length === 0 ? 'primary' : 'secondary'}>
          <Icon name="plus" />
          {t('auth.shops.create')}
        </ButtonLink>
        {admin ? (
          // Khayt's own team only (pnpm admin).
          <ButtonLink href="/admin" prefetch={false}>
            {t('admin.link')}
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
