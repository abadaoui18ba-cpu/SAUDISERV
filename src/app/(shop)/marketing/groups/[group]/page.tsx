import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LINK } from '@/components/modules/reach/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Rows } from '@/components/ui/Rows';
import type { Day } from '@/domain/calendar';
import { runsReach } from '@/domain/modules/reach/access';
import { isGroup } from '@/domain/modules/reach/groups';
import { formatDate } from '@/i18n/format';
import { groupView, type GroupView } from '@/server/modules/reach/people';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('title') };
}

const TONE: Record<GroupView['rows'][number]['state'], ChipTone> = { can: 'good', resting: 'info', unasked: 'idle', unreachable: 'idle' };

/** Who is in a group, and who of them an offer may go to. */
export default async function GroupPage({ params }: { params: Promise<{ group: string }> }) {
  const viewer = await requireModule('reach');
  if (!runsReach(viewer.role)) notFound();
  const [{ group }, locale, t] = await Promise.all([params, getLocale(), getTranslations('reach')]);
  if (!isGroup(group)) notFound();
  const view = await groupView(viewer, group), rest = view.people - view.rows.length;
  const dated = (day: Day | null) => (day ? formatDate(new Date(`${day}T12:00:00Z`), locale) : '—');
  return (
    <>
      <BackLink href="/marketing?tab=groups" label={t('tabs.groups')} />
      <PageHeader
        title={t(`groups.names.${group}`)}
        subtitle={t('groups.sub', { people: view.people, can: view.can })}
        actions={view.can ? <ButtonLink href={`/marketing/campaigns/new?group=${group}`} variant="primary"><Icon name="send" size={16} />{t('groups.write')}</ButtonLink> : null}
      />
      <p className="m-0 max-w-[80ch] text-muted">{t(`groups.why.${group}`)}</p>
      {view.rows.length ? (
        <Rows
          label={t(`groups.names.${group}`)}
          columns={[{ key: 'name', head: t('groups.customer') }, { key: 'last', head: t('groups.lastOrder') }, { key: 'year', head: t('groups.year'), n: true }, ...(group === 'kids' ? [{ key: 'measured', head: t('groups.measured') }] : []), { key: 'state', head: t('groups.offers') }]}
          rows={view.rows.map((r) => ({
            key: r.id,
            name: <Link href={`/customers/${r.id}`} prefetch={false} className={`${LINK} font-semibold`}><bdi>{r.name}</bdi></Link>,
            cells: [dated(r.lastOrder), String(r.yearPieces), ...(group === 'kids' ? [dated(r.kidMeasured)] : [])],
            chip: <Chip tone={TONE[r.state]}>{t(`groups.states.${r.state}`)}</Chip>,
          }))}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('groups.empty')}</p></Card>
      )}
      {rest > 0 ? <p className="m-0 text-muted">{t('more', { count: rest })}</p> : null}
      {view.unasked ? <p className="m-0 max-w-[80ch] text-[12.5px] text-muted">{t('groups.unasked', { count: view.unasked })}</p> : null}
    </>
  );
}
