import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DoneNote, EventList, MobileLinks } from '@/components/admin/parts';
import { ShopPlanCard } from '@/components/admin/ShopPlan';
import { contactOf, doneOf, personLabel, PLAN_TONE, STATE_TONE } from '@/components/admin/text';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextArea } from '@/components/forms/fields';
import { countText } from '@/components/leads/text';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { BackLink } from '@/components/ui/BackLink';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { isNewShop, lastUsed, NOTE_MAX, planState, REASON_MAX, shopState } from '@/domain/admin';
import { formatDate, formatDateTime } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { adminEvents } from '@/server/admin/activity';
import { shopDetail } from '@/server/admin/shops';
import { requireAdmin } from '@/server/admins';
import { listPacks } from '@/server/subscription';
import { pauseShopAction, resumeShopAction, shopNoteAction } from '../../actions';

/** What the shop's page shows of Khayt's record; the rest is on the activity page. */
const EVENTS = 20;

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.shops'))('title') };
}

/**
 * One shop in the console (decisions 279, 281, 284, 297 to 303, 315 and 316): what it is and how
 * much it is used, never its customers or its money; its subscription and plan, with the payments,
 * plan changes and free days Khayt's team records; its team and their accounts; Khayt's notes about
 * it; pausing and resuming it; and what Khayt's team did to it.
 */
export default async function AdminShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: Param }> }) {
  await requireAdmin();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const detail = await shopDetail(id);
  if (!detail) notFound();
  const { shop } = detail;
  const now = new Date();
  const [t, root, locale, events, packs] = await Promise.all([
    getTranslations('admin'),
    getTranslations(),
    getLocale(),
    adminEvents({ shopId: shop.id, size: EVENTS }),
    listPacks('all'),
  ]);
  const name = localName(locale, shop.nameAr, shop.nameEn);
  const other = locale === 'en' ? (shop.nameEn ? shop.nameAr : null) : shop.nameEn;
  const state = shopState(shop, now);
  const plan = planState(shop, now);
  const used = lastUsed(shop);

  return (
    <>
      <BackLink href="/admin/shops" label={t('shop.back')} />
      <PageHeader
        title={name}
        subtitle={other ?? undefined}
        actions={
          <div className="flex flex-wrap gap-1.5 pb-1">
            <Chip tone={STATE_TONE[state]}>{t(`states.${state}`)}</Chip>
            {plan ? <Chip tone={PLAN_TONE[plan]}>{t(`plans.${plan}`)}</Chip> : null}
            {shop.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
            {isNewShop(shop, now) && !shop.isDemo ? <Chip tone="info">{t('states.new')}</Chip> : null}
          </div>
        }
      />
      <DoneNote done={doneOf(one(search.done))} />

      {shop.suspendedAt ? (
        <Note tone="bad" icon="alert">
          <div className="flex flex-col gap-2">
            <p className="m-0">{t('shop.pausedNote', { date: formatDate(shop.suspendedAt, locale) })}</p>
            {detail.pausedReason ? <p className="m-0 font-normal whitespace-pre-line text-ink [overflow-wrap:anywhere]">{t('shop.pausedReason', { reason: detail.pausedReason })}</p> : null}
            <ActionForm action={resumeShopAction} className="flex flex-col items-start gap-2">
              <input type="hidden" name="shopId" value={shop.id} />
              <FormMessage />
              <SubmitButton>{t('shop.resume')}</SubmitButton>
            </ActionForm>
          </div>
        </Note>
      ) : null}

      <KpiList label={t('shop.figures')}>
        <Kpi label={t('shop.customers')} value={countText(shop.customers)} />
        <Kpi label={t('shop.designs')} value={countText(shop.designs)} />
        <Kpi label={t('shop.orders')} value={countText(shop.orders)} sub={t('shops.list.orders30', { count: countText(shop.orders30) })} />
        <Kpi label={t('shop.invoices')} value={countText(shop.invoices)} />
        <Kpi label={t('shop.messages30')} value={countText(shop.messages30)} />
        <Kpi label={t('shop.teamCount')} value={countText(shop.team)} sub={t('shop.joined', { count: countText(shop.joined) })} />
      </KpiList>

      <ShopPlanCard shop={shop} sections={detail.sections} packs={packs} now={now} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] items-start gap-4">
        <Card title={t('shop.facts')} titleId="admin-shop-facts">
          <DefinitionList
            items={[
              { key: 'made', term: t('shop.made'), value: formatDate(shop.createdAt, locale) },
              { key: 'used', term: t('shop.lastUsed'), value: used ? formatDate(used, locale) : t('common.never') },
              {
                key: 'owner',
                term: t('shop.owner'),
                value: shop.ownerId ? (
                  <Link href={`/admin/accounts/${shop.ownerId}`} prefetch={false} className="inline-flex flex-col items-end text-info underline underline-offset-[3px]">
                    {shop.ownerName ? <bdi>{shop.ownerName}</bdi> : null}
                    {shop.ownerEmail ? <span className="text-[12.5px] font-normal [overflow-wrap:anywhere]">{ltr(shop.ownerEmail)}</span> : null}
                  </Link>
                ) : (
                  t('shops.list.noOwner')
                ),
              },
              { key: 'mobile', term: t('shop.ownerMobile'), value: shop.ownerMobile ? <MobileLinks mobile={shop.ownerMobile} className="justify-end" /> : '—' },
              { key: 'cr', term: t('shop.crNumber'), value: detail.crNumber ? <bdi>{detail.crNumber}</bdi> : '—' },
              { key: 'vat', term: t('shop.vatNumber'), value: detail.vatNumber ? <bdi>{detail.vatNumber}</bdi> : detail.noVat ? t('shop.noVat') : '—' },
              {
                key: 'branches',
                term: t('shop.branches'),
                value: detail.branchNames.length ? (
                  <span className="flex flex-col items-end">
                    {detail.branchNames.map((b, i) => (
                      <span key={i} className={b.active ? '' : 'text-muted line-through'}>
                        <bdi>{localName(locale, b.nameAr, b.nameEn)}</bdi>
                      </span>
                    ))}
                  </span>
                ) : (
                  '—'
                ),
              },
            ]}
          />
        </Card>

        <Card title={t('shop.team')} titleId="admin-shop-team">
          <div role="region" aria-label={t('shop.teamLabel')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
            <table className="k-table min-w-0">
              <thead>
                <tr>
                  <th scope="col">{t('shop.name')}</th>
                  <th scope="col">{t('shop.role')}</th>
                  <th scope="col">{t('shop.account')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.team.map((m) => {
                  const contact = contactOf(m);
                  return (
                    <tr key={m.id}>
                      <th scope="row">
                        <bdi className={m.active ? '' : 'text-muted'}>{localName(locale, m.nameAr, m.nameEn)}</bdi>
                        {!m.active ? (
                          <span className="ms-1.5">
                            <Chip>{t('shop.inactive')}</Chip>
                          </span>
                        ) : null}
                      </th>
                      <td className="whitespace-nowrap">{root(`roles.${m.role}`)}</td>
                      <td>
                        {m.userId ? (
                          <span className="flex flex-wrap items-center gap-1.5">
                            <Link href={`/admin/accounts/${m.userId}`} prefetch={false} className="text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                              {contact || t('shop.account')}
                            </Link>
                            {m.accountOff ? <Chip tone="bad">{t('shop.accountOff')}</Chip> : null}
                          </span>
                        ) : (
                          <span className="text-muted">{m.invited ? t('shop.invited') : t('shop.noAccount')}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card id="notes" title={t('shop.notes.title')} titleId="admin-shop-notes">
        <p className="m-0 text-[13px] text-muted">{t('shop.notes.lead')}</p>
        <ActionForm action={shopNoteAction} className="flex flex-col gap-2">
          <input type="hidden" name="shopId" value={shop.id} />
          <TextArea name="body" label={t('shop.notes.body')} rows={3} maxLength={NOTE_MAX} />
          <FormMessage />
          <div>
            <SubmitButton variant="secondary">{t('shop.notes.submit')}</SubmitButton>
          </div>
        </ActionForm>
        {detail.notes.length === 0 ? (
          <p className="m-0 text-muted">{t('shop.notes.empty')}</p>
        ) : (
          <ol className="m-0 flex list-none flex-col p-0">
            {detail.notes.map((n) => (
              <li key={n.id} className="flex flex-col gap-0.5 border-t border-line py-2.5">
                <span className="whitespace-pre-line [overflow-wrap:anywhere]">
                  <bdi>{n.body}</bdi>
                </span>
                <span className="text-[12.5px] text-muted">
                  {t('shop.notes.by', { name: n.author ? personLabel(n.author) : t('activity.someone'), date: formatDateTime(n.at, locale) })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      {shop.suspendedAt ? null : (
        <Card title={t('shop.pause.title')} titleId="admin-shop-pause">
          {shop.isDemo ? (
            <p className="m-0 text-muted">{t('shop.pause.demo')}</p>
          ) : (
            <>
              <p className="m-0 text-[13px] text-muted">{t('shop.pause.lead')}</p>
              <ActionForm action={pauseShopAction} className="flex flex-col gap-2">
                <input type="hidden" name="shopId" value={shop.id} />
                <TextArea name="reason" label={t('shop.pause.reason')} rows={2} maxLength={REASON_MAX} />
                <FormMessage />
                <div>
                  <SubmitButton variant="danger">{t('shop.pause.submit')}</SubmitButton>
                </div>
              </ActionForm>
            </>
          )}
        </Card>
      )}

      <Card
        title={t('shop.activity')}
        titleId="admin-shop-activity"
        actions={
          events.more ? (
            <Link href={`/admin/activity?shop=${shop.id}`} prefetch={false} className="text-[13px] font-semibold text-info underline underline-offset-[3px]">
              {t('overview.help.all')}
            </Link>
          ) : null
        }
      >
        <EventList rows={events.rows} label={t('shop.activity')} />
      </Card>
    </>
  );
}
