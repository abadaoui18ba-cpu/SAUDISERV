import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Card, CardTable } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { can, hasDailyCapacity, RELEASE_1_PERMISSIONS, ROLES } from '@/domain/roles';
import { localName } from '@/i18n/text';
import { listTeam, type Access } from '@/server/team';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('team') };
}

const ACCESS_TONE = { joined: 'good', invited: 'info', none: 'idle' } as const;
const ACCESS_LABEL = { joined: 'joined', invited: 'invited', none: 'notInvited' } as const satisfies Record<Access, string>;

/** Team and roles: the people of the shop, then what each role may do. */
export default async function TeamPage() {
  const viewer = await requireSection('settings');
  const [t, locale, team] = await Promise.all([getTranslations(), getLocale(), listTeam(viewer)]);

  return (
    <>
      <Card
        title={t('team.people')}
        titleId="people"
        actions={
          <ButtonLink href="/settings/team/new" variant="primary">
            <Icon name="plus" />
            {t('team.add')}
          </ButtonLink>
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

      <Card title={t('team.permissions')} titleId="permissions">
        <CardTable label={t('team.permissions')}>
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{t('team.role')}</th>
                {RELEASE_1_PERMISSIONS.map((p) => (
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
                  {RELEASE_1_PERMISSIONS.map((p) =>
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
