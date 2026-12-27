import 'server-only';
import { PgBoss } from 'pg-boss';
import { env } from './env';

/**
 * The job queue lives in its own schema. `pnpm db:setup` creates it, owned by the app's
 * database role, so pg-boss can install and upgrade its own tables there while the role still
 * has no right to create schemas in the database.
 */
export const QUEUE_SCHEMA = 'pgboss';

/**
 * A pg-boss client on the app's database role. Job data carries ids (shop, order), never
 * personal data: a job handler loads what it needs inside withTenant().
 */
export function createQueue(): PgBoss {
  return new PgBoss({
    connectionString: env().DATABASE_URL,
    schema: QUEUE_SCHEMA,
    createSchema: false,
  });
}

/** Customer messages: one job for each message, which carries the shop's id and the message's. */
export const MESSAGE_QUEUE = 'messages.send';

/**
 * The sender tries a message again itself, after a wait, when the provider fails
 * (src/server/messages.ts). The queue tries a job again only when its handler stopped: the
 * database was out of reach, or the worker stopped while sending.
 */
export const MESSAGE_QUEUE_OPTIONS = { notify: true, retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 300 } as const;

export interface MessageJob {
  tenantId: string;
  messageId: string;
}

/** Something that happened, to hand to the modules that take it (src/server/modules/delivery.ts): one job for each event that a module switched on takes. */
export const EVENT_QUEUE = 'modules.event';
/** Everything that waits for a module, when it is switched on. */
export const CATCH_UP_QUEUE = 'modules.catch-up';
/** A module's own work outside a transaction (ModulePort.work), such as sending an invoice to ZATCA. */
export const WORK_QUEUE = 'modules.work';
/** A job that failed every time is looked for again at night (catchUpAll). */
export const EVENT_QUEUE_OPTIONS = { notify: true, retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 60 } as const;
export const CATCH_UP_QUEUE_OPTIONS = { notify: true, retryLimit: 2, retryDelay: 60, expireInSeconds: 3600 } as const;

export const WORK_QUEUE_OPTIONS = { notify: true, retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 900 } as const;

export interface EventJob {
  tenantId: string;
  eventId: string;
}

export interface CatchUpJob {
  tenantId: string;
  module: string;
}

export interface WorkJob {
  tenantId: string;
  module: string;
  /** The module's own */
  id: string;
}

const globalForQueue = globalThis as typeof globalThis & { __khaytJobQueue?: Promise<PgBoss> };

/**
 * The app's client, started once in each process. It only adds jobs, in the transaction of the
 * change that makes them, so it neither looks after the queue nor runs schedules: the worker does.
 */
export function jobQueue(): Promise<PgBoss> {
  globalForQueue.__khaytJobQueue ??= startSender().catch((err: unknown) => {
    globalForQueue.__khaytJobQueue = undefined;
    throw err;
  });
  return globalForQueue.__khaytJobQueue;
}

async function startSender(): Promise<PgBoss> {
  const boss = new PgBoss({
    connectionString: env().DATABASE_URL,
    schema: QUEUE_SCHEMA,
    createSchema: false,
    supervise: false,
    schedule: false,
    max: 2,
    application_name: 'khayt-app-queue',
  });
  boss.on('error', (err) => console.error('[queue] error', err));
  await boss.start();
  await boss.createQueue(MESSAGE_QUEUE, MESSAGE_QUEUE_OPTIONS);
  await boss.createQueue(EVENT_QUEUE, EVENT_QUEUE_OPTIONS);
  await boss.createQueue(CATCH_UP_QUEUE, CATCH_UP_QUEUE_OPTIONS);
  await boss.createQueue(WORK_QUEUE, WORK_QUEUE_OPTIONS);
  return boss;
}

/** Stops the app's client, if it started (tests and scripts, so their process can end). */
export async function stopJobQueue(): Promise<void> {
  const started = globalForQueue.__khaytJobQueue;
  globalForQueue.__khaytJobQueue = undefined;
  if (started) await (await started.catch(() => null))?.stop({ graceful: false });
}
