import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { contactOf, personLabel } from '@/components/admin/text';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatDate, formatDateTime } from '@/i18n/format';
import { listAdmins, requireAdmin } from '@/server/admins';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.admins'))('title') };
}

/** The commands, run from Khayt's folder on the server (docs/operations.md). */
const COMMANDS = [
  { key: 'add', command: 'docker compose run --rm tools pnpm admin add their@example.com' },
  { key: 'remove', command: 'docker compose run --rm tools pnpm admin remove their@example.com' },
  { key: 'list', command: 'docker compose run --rm tools pnpm admin list' },
] as const;

/**
 * Khayt's admins (decision 286), read only: who they are, since when, and when they last signed
 * in. The list changes only on the server, so that nobody can make themselves an admin from a
 * browser; the page shows how.
 */
export default async function AdminAdminsPage() {
  const admin = await requireAdmin();
  const [t, locale, admins] = await Promise.all([getTranslations('admin'), getLocale(), listAdmins()]);

  return (
    <>
      <PageHeader title={t('admins.title')} subtitle={t('admins.lead')} />
      <Card title={t('admins.label')} titleId="admin-admins">
        <div role="region" aria-label={t('admins.label')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
          <table className="k-table min-w-0">
            <thead>
              <tr>
                <th scope="col">{t('admins.who')}</th>
                <th scope="col">{t('admins.since')}</th>
                <th scope="col">{t('admins.lastSignIn')}</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((a) => {
                const contact = contactOf(a);
                const label = personLabel(a);
                return (
                  <tr key={a.id}>
                    <th scope="row">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {a.accountId ? (
                          <Link href={`/admin/accounts/${a.accountId}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                            <bdi>{label}</bdi>
                          </Link>
                        ) : (
                          <bdi>{label}</bdi>
                        )}
                        {a.accountId === admin.userId ? <Chip tone="dark">{t('admins.you')}</Chip> : null}
                      </span>
                      {a.name && contact ? <span className="block text-[12px] font-normal whitespace-nowrap text-muted [font-variant-numeric:tabular-nums]">{contact}</span> : null}
                      {a.userId ? null : <span className="block text-[12px] font-normal text-muted">{t('admins.byNumber')}</span>}
                    </th>
                    <td className="whitespace-nowrap">{formatDate(a.since, locale)}</td>
                    <td className="whitespace-nowrap">{a.lastSignInAt ? formatDateTime(a.lastSignInAt, locale) : <span className="text-muted">{t('common.never')}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={t('admins.change')} titleId="admin-admins-change">
        <p className="m-0 text-[13px] text-muted">
          {t('admins.changeLead')} <code dir="ltr">/srv/khayt</code>
        </p>
        <dl className="m-0 flex flex-col gap-3">
          {COMMANDS.map((c) => (
            <div key={c.key} className="flex flex-col gap-1">
              <dt className="text-xs font-semibold text-muted">{t(`admins.${c.key}`)}</dt>
              <dd className="m-0">
                {/* Commands read left to right in both languages. */}
                <pre dir="ltr" className="m-0 overflow-x-auto rounded-lg bg-surface-2 px-3 py-2 text-start text-[13px]">
                  <code>{c.command}</code>
                </pre>
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}
