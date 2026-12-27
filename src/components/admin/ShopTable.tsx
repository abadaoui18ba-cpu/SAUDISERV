import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { countText } from '@/components/leads/text';
import { Chip } from '@/components/ui/Chip';
import { isNewShop, lastUsed, planState, shopState } from '@/domain/admin';
import { shopAccess } from '@/domain/subscription';
import { formatDate } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import type { AdminShop } from '@/server/admin/shops';
import { listPacks } from '@/server/subscription';
import { MobileLinks } from './parts';
import { PLAN_TONE, STATE_TONE } from './text';

/**
 * Shops in a table (the overview's newest, the shops list): each opens on its page. Figures only:
 * its owner, when it was made and last used, its customers, orders and team, its state, and where
 * it stands with its subscription, on which plan, until when.
 */
export async function ShopTable({ rows, label, now }: { rows: AdminShop[]; label: string; now: Date }) {
  const [t, root, locale, packs] = await Promise.all([getTranslations('admin'), getTranslations(), getLocale(), listPacks('all')]);
  const packName = new Map(packs.map((p) => [p.id, localName(locale, p.nameAr, p.nameEn)]));
  const num = 'n';
  return (
    <div role="region" aria-label={label} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
      <table className="k-table">
        <thead>
          <tr>
            <th scope="col">{t('shops.list.shop')}</th>
            <th scope="col">{t('shops.list.owner')}</th>
            <th scope="col">{t('shops.list.made')}</th>
            <th scope="col">{t('shops.list.lastUsed')}</th>
            <th scope="col" className={num}>
              {t('shops.list.customers')}
            </th>
            <th scope="col" className={num}>
              {t('shops.list.orders')}
            </th>
            <th scope="col" className={num}>
              {t('shops.list.team')}
            </th>
            <th scope="col">{t('shops.list.state')}</th>
            <th scope="col">{t('shops.list.plan')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const used = lastUsed(s);
            const state = shopState(s, now);
            const plan = planState(s, now);
            const access = shopAccess(s, now);
            const until = access.state === 'trial' || access.state === 'paid' ? access.endsAt : access.state === 'demo' ? null : access.since;
            return (
              <tr key={s.id}>
                <th scope="row" className="min-w-[180px]">
                  <Link href={`/admin/shops/${s.id}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                    <bdi>{localName(locale, s.nameAr, s.nameEn)}</bdi>
                  </Link>
                  {s.isDemo || isNewShop(s, now) ? (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {s.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
                      {isNewShop(s, now) && !s.isDemo ? <Chip tone="info">{t('states.new')}</Chip> : null}
                    </span>
                  ) : null}
                </th>
                <td className="max-w-[260px]">
                  {s.ownerId ? (
                    <span className="flex flex-col items-start">
                      {s.ownerName ? <bdi>{s.ownerName}</bdi> : null}
                      {s.ownerMobile ? <MobileLinks mobile={s.ownerMobile} className="text-[12px]" /> : null}
                      {s.ownerEmail ? <span className="text-[12px] whitespace-nowrap text-muted">{ltr(s.ownerEmail)}</span> : null}
                    </span>
                  ) : (
                    <span className="text-muted">{t('shops.list.noOwner')}</span>
                  )}
                </td>
                <td className="whitespace-nowrap">{formatDate(s.createdAt, locale)}</td>
                <td className="whitespace-nowrap">{used ? formatDate(used, locale) : <span className="text-muted">{t('common.never')}</span>}</td>
                <td className={num}>{countText(s.customers)}</td>
                <td className={num}>
                  {countText(s.orders)}
                  {s.orders30 ? <span className="block text-[12px] whitespace-nowrap text-muted">{t('shops.list.orders30', { count: countText(s.orders30) })}</span> : null}
                </td>
                <td className={num}>{countText(s.team)}</td>
                <td>
                  <Chip tone={STATE_TONE[state]}>{t(`states.${state}`)}</Chip>
                </td>
                <td className="whitespace-nowrap">
                  {plan ? (
                    <span className="flex flex-col items-start gap-0.5">
                      <Chip tone={PLAN_TONE[plan]}>{t(`plans.${plan}`)}</Chip>
                      {s.packId && packName.has(s.packId) ? <bdi className="text-[12.5px] font-semibold">{packName.get(s.packId)}</bdi> : null}
                      {until ? <span className="text-[12px] text-muted">{t(plan === 'locked' ? 'shops.list.since' : 'shops.list.until', { date: formatDate(until, locale) })}</span> : null}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
