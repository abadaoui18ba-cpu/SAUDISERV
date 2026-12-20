import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { describeEntry } from '@/components/activity/describe';
import { ACTIVITY_NAMESPACES, activityFormat, type ActivityMessages, type LooseTranslate } from '@/components/activity/format';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { SegLinks } from '@/components/ui/SegLinks';
import { ACTIVITY_GROUPS, isActivityGroup, type ActivityEntry, type ActivityGroup } from '@/domain/activity';
import { riyadhDay, riyadhTime } from '@/domain/calendar';
import { formatDay, formatTime } from '@/i18n/format';
import { activityLog } from '@/server/activity';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('activity'))('title') };
}

/** The translators the log's wording needs; its keys are built from the entries, so untyped. */
async function activityMessages(): Promise<ActivityMessages> {
  const translators = getTranslations as unknown as (namespace: string) => Promise<LooseTranslate>;
  const out: Partial<ActivityMessages> = {};
  for (const [name, namespace] of Object.entries(ACTIVITY_NAMESPACES) as [keyof ActivityMessages, string][]) out[name] = await translators(namespace);
  return out as ActivityMessages;
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** The log's address for a group, from its newest entries or from before an entry. */
function logHref(group: ActivityGroup, before?: string): string {
  const params = new URLSearchParams();
  if (group !== 'all') params.set('show', group);
  if (before) params.set('before', before);
  const query = params.toString();
  return query ? `/settings/activity?${query}` : '/settings/activity';
}

/**
 * The activity log (owner only): the audit log in words, newest first, a day at a time. Each
 * entry says what happened, what changed and who did it, and opens what it is about. Nothing
 * here can be changed: the app's database role can't update or delete the log.
 */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: Param; before?: Param }> }) {
  const viewer = await requireSection('settings');
  const search = await searchParams;
  const asked = one(search.show);
  const group: ActivityGroup = isActivityGroup(asked) ? asked : 'all';
  const before = one(search.before) ?? null;
  const [t, locale, page] = await Promise.all([getTranslations('activity'), getLocale(), activityLog(viewer, group, before)]);
  const f = activityFormat(locale, await activityMessages());

  const days: { day: string; entries: ActivityEntry[] }[] = [];
  for (const entry of page.entries) {
    const day = riyadhDay(entry.at);
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }

  return (
    <Card title={t('title')} titleId="activity-title">
      <p className="m-0 max-w-[70ch] text-muted">{t('lead')}</p>
      <SegLinks label={t('filterLabel')} items={ACTIVITY_GROUPS.map((g) => ({ key: g, href: logHref(g), label: t(`groups.${g}`), current: g === group }))} />
      {page.entries.length === 0 ? (
        <p className="m-0 text-muted">{page.lost ? t('lost') : group === 'all' ? t('empty') : t('emptyGroup')}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {days.map(({ day, entries }) => (
            <section key={day} aria-labelledby={`day-${day}`} className="flex flex-col">
              <h3 id={`day-${day}`} className="m-0 border-b border-line pb-1.5 text-[13px] font-bold text-muted">
                {formatDay(day, locale, true)}
              </h3>
              <ol className="m-0 flex list-none flex-col p-0">
                {entries.map((entry) => {
                  const d = describeEntry(entry, page.names, f);
                  const title = <span className="font-semibold">{d.title}</span>;
                  return (
                    <li key={entry.id} className="flex gap-2.5 border-b border-line py-2.5 last:border-b-0">
                      <span aria-hidden="true" className="mt-[7px] size-2 flex-none rounded-full bg-info" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {d.href ? (
                          <Link href={d.href} prefetch={false} className="inline-flex items-start gap-1 self-start text-ink no-underline hover:underline underline-offset-4">
                            {title}
                            <Icon name="next" size={16} className="mt-[3px] flex-none text-muted rtl:-scale-x-100" />
                          </Link>
                        ) : (
                          title
                        )}
                        {d.details.length ? (
                          <ul className="m-0 flex list-none flex-col p-0 text-[13.5px]">
                            {d.details.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="m-0 text-[12.5px] text-muted">
                          <time dateTime={entry.at.toISOString()} className="[font-variant-numeric:tabular-nums]">
                            {formatTime(riyadhTime(entry.at), locale)}
                          </time>
                          {' · '}
                          <bdi>{d.actor}</bdi>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
      {before !== null || page.older ? (
        <div className="flex flex-wrap gap-2">
          {page.older ? (
            <Link href={logHref(group, page.older)} scroll={false} className={buttonClass('secondary', 'sm')}>
              {t('older')}
            </Link>
          ) : null}
          {before !== null ? (
            <Link href={logHref(group)} scroll={false} className={buttonClass('quiet', 'sm')}>
              {t('newest')}
            </Link>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
