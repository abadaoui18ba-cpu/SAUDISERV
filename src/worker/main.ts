/**
 * The worker: runs queued jobs (messages, reminders) outside web requests.
 * Start it with `pnpm worker`. Message handlers arrive with M7.
 */
import 'dotenv/config';
import { deleteExpiredAuthData } from '@/server/auth/cleanup';
import { createQueue } from '@/server/queue';

/** Every night at 03:17 Riyadh time. */
const AUTH_CLEANUP = { queue: 'auth-cleanup', cron: '17 3 * * *', tz: 'Asia/Riyadh' } as const;

async function main() {
  const boss = createQueue();
  boss.on('error', (err) => console.error('[worker] queue error', err));
  await boss.start();

  await boss.createQueue(AUTH_CLEANUP.queue);
  await boss.schedule(AUTH_CLEANUP.queue, AUTH_CLEANUP.cron, null, { tz: AUTH_CLEANUP.tz });
  await boss.work(AUTH_CLEANUP.queue, async () => {
    const deleted = await deleteExpiredAuthData();
    console.log('[worker] auth cleanup', deleted);
  });
  console.log('[worker] ready');

  const stop = async (signal: string) => {
    console.log(`[worker] ${signal}: finishing running jobs`);
    await boss.stop({ graceful: true, timeout: 20_000 });
    process.exit(0);
  };
  process.once('SIGTERM', () => void stop('SIGTERM'));
  process.once('SIGINT', () => void stop('SIGINT'));
}

main().catch((err: unknown) => {
  console.error('[worker] failed to start', err);
  process.exit(1);
});
