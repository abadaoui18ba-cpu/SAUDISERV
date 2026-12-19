/**
 * The worker: runs queued jobs (messages, reminders) outside web requests.
 * Start it with `pnpm worker`. Handlers are added by the milestones that need them (M7).
 */
import 'dotenv/config';
import { createQueue } from '@/server/queue';

async function main() {
  const boss = createQueue();
  boss.on('error', (err) => console.error('[worker] queue error', err));
  await boss.start();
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
