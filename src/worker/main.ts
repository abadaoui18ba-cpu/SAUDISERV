/**
 * The worker: runs queued jobs outside web requests. It sends customer messages
 * (src/server/sending.ts) and, every night, deletes expired sign-in data and applies the
 * retention rule (src/server/retention.ts), to the shops and to the visits (src/server/tracking.ts).
 * It hands what happens in the shops to the modules that take it (src/server/modules/delivery.ts).
 * Every minute it shows that it works (src/server/health.ts). Start it with `pnpm worker`.
 */
import 'dotenv/config';
import { createServer } from 'node:http';
import { PgBoss } from 'pg-boss';
import { deleteExpiredAuthData } from '@/server/auth/cleanup';
import { settleForHand } from '@/server/by-hand';
import { env } from '@/server/env';
import { beat } from '@/server/health';
import { catchUp, catchUpAll, deliverEvent, doWork, sweepAll } from '@/server/modules/delivery';
import {
  CATCH_UP_QUEUE,
  CATCH_UP_QUEUE_OPTIONS,
  EVENT_QUEUE,
  EVENT_QUEUE_OPTIONS,
  MESSAGE_QUEUE,
  MESSAGE_QUEUE_OPTIONS,
  QUEUE_SCHEMA,
  WORK_QUEUE,
  WORK_QUEUE_OPTIONS,
  type CatchUpJob,
  type EventJob,
  type MessageJob,
  type WorkJob,
} from '@/server/queue';
import { applyRetention } from '@/server/retention';
import { dispatchMessage, MessageBusyError } from '@/server/sending';
import { forgetOldVisits } from '@/server/tracking';

/** Every night at 03:17 Riyadh time. */
const AUTH_CLEANUP = { queue: 'auth-cleanup', cron: '17 3 * * *', tz: 'Asia/Riyadh' } as const;
/** Every night at 03:47 Riyadh time, when the shops are closed. */
const RETENTION = { queue: 'retention', cron: '47 3 * * *', tz: 'Asia/Riyadh' } as const;

/** Every night at 04:17 Riyadh time: what waits for a module and whose job was lost. */
const MODULES_NIGHT = { queue: 'modules.night', cron: '17 4 * * *', tz: 'Asia/Riyadh', options: { expireInSeconds: 3 * 3600 } } as const;

/** Every hour: the modules' own work whose job was lost (an invoice that ZATCA must have within a day). */
const MODULES_HOUR = { queue: 'modules.hour', cron: '23 * * * *', tz: 'Asia/Riyadh', options: { expireInSeconds: 1800 } } as const;

/** Every minute, a sign of life. A job like the others: it shows that the queue and its schedule work, not only the program. */
const ALIVE = { queue: 'alive', cron: '* * * * *', options: { retryLimit: 0, expireInSeconds: 60, retentionSeconds: 120, deleteAfterSeconds: 3600 } } as const;

/** Messages sent at once by this worker. */
const MESSAGE_CONCURRENCY = 4;

async function main() {
  const boss = new PgBoss({ connectionString: env().DATABASE_URL, schema: QUEUE_SCHEMA, createSchema: false, useListenNotify: true, application_name: 'khayt-worker' });
  boss.on('error', (err) => console.error('[worker] queue error', err));
  await boss.start();

  await boss.createQueue(AUTH_CLEANUP.queue);
  await boss.schedule(AUTH_CLEANUP.queue, AUTH_CLEANUP.cron, null, { tz: AUTH_CLEANUP.tz });
  await boss.work(AUTH_CLEANUP.queue, async () => {
    const deleted = await deleteExpiredAuthData();
    console.log('[worker] auth cleanup', deleted);
  });

  await boss.createQueue(RETENTION.queue);
  await boss.schedule(RETENTION.queue, RETENTION.cron, null, { tz: RETENTION.tz });
  await boss.work(RETENTION.queue, async () => {
    const run = await applyRetention();
    console.log('[worker] retention', run);
    const visits = await forgetOldVisits();
    console.log('[worker] retention of visits', visits);
  });

  await boss.createQueue(ALIVE.queue, ALIVE.options);
  await boss.schedule(ALIVE.queue, ALIVE.cron);
  await boss.work(ALIVE.queue, async () => beat('worker'));

  const settled = await settleForHand();
  if (settled.unsent || settled.waiting) console.log('[worker] messages the shops send themselves', settled);

  await boss.createQueue(MESSAGE_QUEUE, MESSAGE_QUEUE_OPTIONS);
  // A new message wakes the worker at once (the queue's notify). Each slot takes one message at a
  // time and, while there are more waiting, takes the next straight away (burstWhenBatchFull)
  // rather than after the polling wait, so a marketing send or a backlog goes out without pauses.
  const polling = { localConcurrency: MESSAGE_CONCURRENCY, batchSize: 1, burstWhenBatchFull: true, pollingIntervalSeconds: 2 } as const;
  await boss.work<MessageJob>(MESSAGE_QUEUE, polling, async (jobs) => {
    for (const job of jobs) {
      try {
        const result = await dispatchMessage(job.data.tenantId, job.data.messageId);
        if (result !== 'sent') console.log('[worker] message', job.data.messageId, result);
      } catch (err) {
        // Thrown back to the queue, which tries the job again after its wait.
        if (!(err instanceof MessageBusyError)) console.error('[worker] message', job.data.messageId, err);
        throw err;
      }
    }
  });

  await boss.createQueue(EVENT_QUEUE, EVENT_QUEUE_OPTIONS);
  await boss.work<EventJob>(EVENT_QUEUE, { batchSize: 1, burstWhenBatchFull: true, pollingIntervalSeconds: 5 }, async (jobs) => {
    for (const job of jobs) {
      try {
        await deliverEvent(job.data.tenantId, job.data.eventId);
      } catch (err) {
        // Thrown back to the queue, which tries the job again after its wait.
        console.error('[worker] event', job.data.eventId, err);
        throw err;
      }
    }
  });
  await boss.createQueue(CATCH_UP_QUEUE, CATCH_UP_QUEUE_OPTIONS);
  await boss.work<CatchUpJob>(CATCH_UP_QUEUE, { batchSize: 1 }, async (jobs) => {
    for (const job of jobs) console.log('[worker] module caught up', job.data.module, await catchUp(job.data.tenantId, job.data.module));
  });
  await boss.createQueue(MODULES_NIGHT.queue, MODULES_NIGHT.options);
  await boss.schedule(MODULES_NIGHT.queue, MODULES_NIGHT.cron, null, { tz: MODULES_NIGHT.tz });
  await boss.work(MODULES_NIGHT.queue, async () => {
    const run = await catchUpAll();
    if (run.taken || run.failed) console.log('[worker] events that waited for modules', run);
  });

  await boss.createQueue(WORK_QUEUE, WORK_QUEUE_OPTIONS);
  await boss.work<WorkJob>(WORK_QUEUE, { localConcurrency: 4, batchSize: 1, burstWhenBatchFull: true, pollingIntervalSeconds: 2 }, async (jobs) => {
    for (const job of jobs) {
      try {
        await doWork(job.data);
      } catch (err) {
        console.error('[worker] work of', job.data.module, job.data.id, err);
        throw err;
      }
    }
  });
  await boss.createQueue(MODULES_HOUR.queue, MODULES_HOUR.options);
  await boss.schedule(MODULES_HOUR.queue, MODULES_HOUR.cron, null, { tz: MODULES_HOUR.tz });
  await boss.work(MODULES_HOUR.queue, async () => sweepAll());

  const port = env().WORKER_HEALTH_PORT;
  const health = port
    ? createServer((req, res) => {
        const ok = req.url === '/health';
        res.writeHead(ok ? 200 : 404, { 'content-type': 'text/plain' }).end(ok ? 'ok' : 'not found');
      }).listen(port)
    : null;
  await beat('worker');
  console.log('[worker] ready');

  const stop = async (signal: string) => {
    console.log(`[worker] ${signal}: finishing running jobs`);
    health?.close();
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
