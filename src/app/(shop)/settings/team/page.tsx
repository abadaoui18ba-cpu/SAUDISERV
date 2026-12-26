import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PlanRoom } from '@/components/subscription/PlanRoom';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Card, CardTable } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { roomFor } from '@/domain/packs';
import { DEVICE_NAME_MAX } from '@/domain/production';
import { can, hasDailyCapacity, ROLES, shownPermissions } from '@/domain/roles';
import { formatDate, formatDateTime } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { planUse } from '@/server/limits';
import { openModules } from '@/server/modules/gate';
import { listTeam, type Access } from '@/server/team';
import { requireSection } from '@/server/viewer';
import { currentDevice, listDevices } from '@/server/workshop';
import { setUpTabletAction, signOutTabletAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('team') };
}

const ACCESS_TONE = { joined: 'good', invited: 'info', none: 'idle' } as const;
const ACCESS_LABEL = { joined: 'joined', invited: 'invited', none: 'notInvited' } as const satisfies Record<Access, string>;

/** Team and roles: the people of the shop, the workshop tablets, then what each role may do. */
export default async function TeamPage() {
  const viewer = await requireSection('settings');
  const [t, locale, team, device, use, sections] = await Promise.all([getTranslations(), getLocale(), listTeam(viewer), currentDevice(), planUse(viewer), openModules(viewer)]);
  const devices = await listDevices(viewer, device?.id ?? null);
  const tabletLimit = use.limits?.tablets ?? null;
  const permissions = shownPermissions(sections.includes('stock') || sections.includes('buy'));

  return (
    <>
      <Card
        title={t('team.people')}
        titleId="people"
        actions={
          <PlanRoom use={use} items={['team']}>
            <ButtonLink href="/settings/team/new" variant="primary">
              <Icon name="plus" />
              {t('team.add')}
            </ButtonLink>
          </PlanRoom>
        }
      >
        <CardTable label={t('team.people')}>
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{t('team.name')}</th>
                <th scope="col">{t('team.role')}</th>
                <th scope="col">{t('team.worksAt')}</th>
                <th scope="col" className="n">
                  {t('team.capacity')}
                </th>
                <th scope="col">{t('team.access')}</th>
              </tr>
            </thead>
            <tbody>
              {team.map((p) => {
                const name = localName(locale, p.nameAr, p.nameEn);
                return (
                  <tr key={p.id} className={p.active ? undefined : 'text-muted'}>
                    <th scope="row">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={name} />
                        <Link href={`/settings/team/${p.id}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                          {name}
                        </Link>
                        {p.id === viewer.staffId ? <Chip tone="dark">{t('team.you')}</Chip> : null}
                        {!p.active ? <Chip>{t('team.left')}</Chip> : null}
                      </span>
                    </th>
                    <td>{t(`roles.${p.role}`)}</td>
                    <td>{localName(locale, p.branchNameAr, p.branchNameEn)}</td>
                    <td className="n">{hasDailyCapacity(p.role) && p.dailyCapacity ? t('team.pcs', { count: p.dailyCapacity }) : '–'}</td>
                    <td>{p.active ? <Chip tone={ACCESS_TONE[p.access]}>{t(`team.${ACCESS_LABEL[p.access]}`)}</Chip> : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardTable>
      </Card>

      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title={t('team.tablets.title')} titleId="tablets">
          <p className="m-0 text-muted">{t('team.tablets.lead')}</p>
          {devices.length ? (
            <CardTable label={t('team.tablets.title')}>
              <table className="k-table">
                <thead>
                  <tr>
                    <th scope="col">{t('team.tablets.name')}</th>
                    <th scope="col">{t('team.tablets.setUpOn')}</th>
                    <th scope="col">{t('team.tablets.lastUsed')}</th>
                    <th scope="col">
                      <span className="sr-only">{t('team.tablets.signOut')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((d) => (
                    <tr key={d.id}>
                      <th scope="row">
                        <span className="flex flex-wrap items-center gap-2">
                          <bdi className="font-semibold">{d.name}</bdi>
                          {d.current ? <Chip tone="info">{t('team.tablets.this')}</Chip> : null}
                        </span>
                      </th>
                      <td>
                        {formatDate(d.createdAt, locale)} · <bdi>{localName(locale, d.setUpByAr, d.setUpByEn)}</bdi>
                      </td>
                      <td>{formatDateTime(d.lastSeenAt, locale)}</td>
                      <td className="text-end">
                        <form action={signOutTabletAction.bind(null, d.id)}>
                          <button type="submit" aria-label={t('team.tablets.signOutOf', { name: d.name })} className={buttonClass('danger', 'sm')}>
                            {t('team.tablets.signOut')}
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardTable>
          ) : (
            <p className="m-0">{t('team.tablets.none')}</p>
          )}
        </Card>

        <Card title={t('team.tablets.setUp')} titleId="set-up">
          {tabletLimit !== null && !roomFor(use.limits, 'tablets', use.counts.tablets) ? (
            // At the plan's number of tablets the form gives way to the plan (decision 317).
            <div className="flex flex-col items-start gap-2.5">
              <p className="m-0">{t('packs.refused.tablets', { limit: tabletLimit })}</p>
              <ButtonLink href="/subscribe" variant="secondary">
                {t('subscription.setup.change')}
              </ButtonLink>
            </div>
          ) : (
            <ActionForm action={setUpTabletAction} className="flex flex-col items-start gap-2.5">
              {tabletLimit !== null ? (
                <p className="m-0 text-[13px] text-muted">
                  {t('packs.items.tablets')}: <b className="font-semibold text-ink [font-variant-numeric:tabular-nums]">{t('packs.used', { used: use.counts.tablets, limit: tabletLimit })}</b>
                </p>
              ) : null}
              <TextField name="name" label={t('team.tablets.tabletName')} hint={t('team.tablets.tabletHint')} maxLength={DEVICE_NAME_MAX} className="w-full" />
              <p className="m-0 text-[12.5px] text-muted">{t('team.tablets.setUpHint')}</p>
              <SubmitButton variant="secondary">{t('team.tablets.setUpButton')}</SubmitButton>
              <FormMessage />
            </ActionForm>
          )}
        </Card>
      </div>

      <Card title={t('team.permissions')} titleId="permissions">
        <CardTable label={t('team.permissions')}>
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{t('team.role')}</th>
                {permissions.map((p) => (
                  <th key={p} scope="col" className="c">
                    {t(`perms.${p}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROLES.map((role) => (
                <tr key={role}>
                  <th scope="row">{t(`roles.${role}`)}</th>
                  {permissions.map((p) =>
                    can(role, p) ? (
                      <td key={p} className="c text-good">
                        <Icon name="check" size={16} className="inline-block" />
                        <span className="sr-only">{t('team.yes')}</span>
                      </td>
                    ) : (
                      <td key={p} className="c text-muted">
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">{t('team.no')}</span>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardTable>
      </Card>
    </>
  );
}
