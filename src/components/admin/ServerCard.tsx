import { getLocale, getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { GB, PARTS, type Part, type Signs } from '@/domain/health';
import { formatDateTime } from '@/i18n/format';
import { CopyCommand } from './CopyCommand';

/** What puts each part right again, on the server as deploy/setup-server.sh installs it. */
const COMMAND: Record<Part, string> = {
  storage: 'cd /srv/khayt && docker compose restart storage',
  worker: 'cd /srv/khayt && docker compose restart worker',
  disk: 'docker image prune -f; docker builder prune -af',
  backup: 'cd /srv/khayt && docker compose run --rm -T -v ./backups:/app/backups tools pnpm -s backup; tail -n 20 /var/log/khayt-backup.log',
  emails: "cd /srv/khayt && docker compose logs --no-log-prefix app | grep '\\[email\\] not sent' | tail -n 5",
};

const STATE = { storage: 'down', worker: 'down', disk: 'low', backup: 'late', emails: 'stuck' } as const;

/** Bytes as whole gigabytes, or with one digit after the point when there are few: "4.2". */
function gigabytes(bytes: number): string {
  const gb = bytes / GB;
  return gb < 10 ? (Math.floor(gb * 10) / 10).toString() : Math.floor(gb).toString();
}

/**
 * The parts of Khayt that nobody sees, on the console's first page (decisions 371 and 375): each one's
 * state in words, and what to do about one that stopped. First on the page then, last otherwise.
 * Emails are among them once they are on: until then, they are still to set up (NeedsCard).
 */
export async function ServerCard({ signs, down }: { signs: Signs; down: Part[] }) {
  const [t, locale] = await Promise.all([getTranslations('admin.overview.server'), getLocale()]);
  const { beats, disk } = signs;
  const time = (at: Date | undefined) => (at ? formatDateTime(at, locale) : '');
  const text: Record<Part, (stopped: boolean) => string> = {
    storage: (stopped) => t(stopped ? 'storage.down' : 'storage.up'),
    worker: (stopped) => t(stopped ? 'worker.down' : 'worker.up', { time: time(beats.worker ?? beats.counting) }),
    disk: (stopped) => (disk ? t(stopped ? 'disk.down' : 'disk.up', { free: gigabytes(disk.free), total: gigabytes(disk.total) }) : t('disk.unknown')),
    backup: (stopped) => (stopped ? t('backup.down', { time: time(beats.backup ?? beats.counting) }) : beats.backup ? t('backup.up', { time: time(beats.backup) }) : t('backup.none')),
    emails: (stopped) =>
      stopped ? t('emails.down', { time: time(beats.emailFailed) }) : beats.emailSent ? t('emails.up', { time: time(beats.emailSent) }) : t('emails.none'),
  };
  return (
    <Card title={t('title')} titleId="admin-server">
      {down.length ? <p className="m-0 text-muted">{t('stopped')}</p> : null}
      <ul className="m-0 flex list-none flex-col p-0">
        {PARTS.filter((part) => part !== 'emails' || signs.emails).map((part) => {
          const stopped = down.includes(part);
          return (
            <li key={part} className="flex items-start gap-2.5 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
              <Icon name={stopped ? 'alert' : 'check'} size={18} className={`mt-0.5 flex-none ${stopped ? 'text-bad' : 'text-good'}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3 className="m-0 flex flex-wrap items-center gap-2 text-[14.5px] font-bold">
                  {t(`${part}.title`)}
                  {stopped ? <Chip tone="bad">{t(`state.${STATE[part]}`)}</Chip> : null}
                </h3>
                <p className="m-0 text-[13.5px] text-muted">{text[part](stopped)}</p>
                {stopped ? <CopyCommand id={`server-${part}`} value={COMMAND[part]} /> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
