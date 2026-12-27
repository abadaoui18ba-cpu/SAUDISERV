import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import type { GroupsView } from '@/server/modules/reach/people';
import { LINK, type TabProps } from './text';

/** The shop's customers in groups read from its own orders and measurements, and how many of each may hear from it (decision 472). */
export function GroupsTab({ view, t }: TabProps & { view: GroupsView }) {
  const share = view.customers ? Math.round((view.agreed / view.customers) * 100) : 0;
  return (
    <>
      <KpiList label={t('tabs.groups')}>
        <Kpi label={t('groups.customers')} value={String(view.customers)} />
        <Kpi label={t('groups.agreed')} value={String(view.agreed)} sub={view.customers ? t('percent', { n: share }) : undefined} tone={view.agreed ? 'good' : undefined} />
        <Kpi label={t('groups.reachable')} value={String(view.reachable)} sub={t('groups.reachableSub')} />
      </KpiList>
      <Note tone="info">{t('groups.consent')}</Note>
      <Rows
        label={t('groups.list')}
        columns={[{ key: 'group', head: t('groups.group') }, { key: 'people', head: t('groups.people'), n: true }, { key: 'can', head: t('groups.can'), n: true }]}
        rows={view.groups.map((g) => ({
          key: g.group,
          name: (
            <span className="flex min-w-0 flex-col gap-0.5">
              <Link href={`/marketing/groups/${g.group}`} prefetch={false} className={`${LINK} font-semibold`}>{t(`groups.names.${g.group}`)}</Link>
              <small className="max-w-[60ch] text-[12.5px] font-normal text-muted">{t(`groups.why.${g.group}`)}</small>
            </span>
          ),
          cells: [String(g.people), <span key="can" className="flex flex-col"><b>{g.can}</b>{g.resting ? <small className="text-[12.5px] text-muted">{t('groups.resting', { count: g.resting })}</small> : null}</span>],
          action: g.can ? (
            <ButtonLink href={`/marketing/campaigns/new?group=${g.group}`} size="sm" prefetch={false} aria-label={t('groups.writeTo', { group: t(`groups.names.${g.group}`) })}>
              <Icon name="send" size={16} />
              {t('groups.write')}
            </ButtonLink>
          ) : <small className="text-[12.5px] text-muted">{t('groups.nobody')}</small>,
        }))}
      />
    </>
  );
}
