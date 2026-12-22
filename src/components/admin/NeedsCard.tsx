import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import type { KhaytNeed } from '@/domain/admin';
import { CopyCommand } from './CopyCommand';

/** Turns Khayt's emails on (docs/operations.md, "Emails"), on the server as deploy/setup-server.sh installs it. */
const EMAILS_COMMAND = 'bash /srv/khayt/deploy/set-email.sh';

/** Where to do it: a page of the console, or, for the last two, outside it. */
const PAGE: Record<Exclude<KhaytNeed, 'emails' | 'watch'>, string> = {
  contact: '/admin/subscription#details',
  bank: '/admin/subscription#details',
  plan: '/admin/subscription#plans',
};

/**
 * What Khayt still needs before a shop can subscribe by itself (decision 366) and someone is told
 * when it stops (371), first on the console until nothing is missing: what each one stops, and
 * where to do it.
 */
export async function NeedsCard({ needs, healthUrl }: { needs: KhaytNeed[]; healthUrl: string }) {
  if (needs.length === 0) return null;
  const t = await getTranslations('admin.overview.needs');
  return (
    <Card title={t('title')} titleId="admin-needs">
      <p className="m-0 text-muted">{t('lead')}</p>
      <ul className="m-0 flex list-none flex-col p-0">
        {needs.map((need) => (
          <li key={need} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex min-w-0 flex-[1_1_300px] items-start gap-2.5">
              <Icon name="alert" size={18} className="mt-0.5 flex-none text-late" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className="m-0 text-[14.5px] font-bold">{t(`${need}.title`)}</h3>
                <p className="m-0 text-[13.5px] text-muted">{t(`${need}.why`)}</p>
                {need === 'emails' ? <CopyCommand id="emails-command" value={EMAILS_COMMAND} /> : null}
                {need === 'watch' ? <CopyCommand id="health-address" value={healthUrl} /> : null}
              </div>
            </div>
            {need === 'emails' || need === 'watch' ? null : (
              <ButtonLink href={PAGE[need]} size="sm" prefetch={false}>
                {t(`${need}.do`)}
              </ButtonLink>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
