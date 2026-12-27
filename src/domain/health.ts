/**
 * Whether the parts of Khayt that nobody sees still work (decisions 371 and 375): the file storage,
 * the job worker, the server's disk, the nightly backup and Khayt's emails. The console's first page
 * shows them, and GET /api/health/all answers them to a monitoring service outside the server
 * (src/server/health.ts).
 */

/**
 * The signs of life kept in the database: the worker's each minute, a backup's once it is made, the
 * last email that went out and the last one that couldn't (`emailSent`, `emailFailed`), the last time
 * someone outside asked (`watched`), and since when they are kept (`counting`).
 */
export type Beat = 'worker' | 'backup' | 'emailSent' | 'emailFailed' | 'watched' | 'counting';

export const HEALTH = {
  /** The worker shows itself every minute; an update stops it for a moment. */
  workerMinutes: 10,
  /** A backup is made every night: a day and a half covers a slow one, never a missing one. */
  backupHours: 36,
  /** An update needs a few GB to build the new version, and a full disk stops the database. */
  diskFreeGb: 8,
  /** Asked from outside within this time: a service watches (they ask every few minutes). */
  watchedHours: 24,
} as const;

/** What may stop without anyone seeing it, in the order the console shows them. */
export const PARTS = ['storage', 'worker', 'disk', 'backup', 'emails'] as const;
export type Part = (typeof PARTS)[number];

export interface Signs {
  /** The file storage answered. */
  storage: boolean;
  /** The server's disk, in bytes; null when it can't be read. */
  disk: { free: number; total: number } | null;
  /** Khayt sends emails (EMAIL_DRIVER). */
  emails: boolean;
  beats: Partial<Record<Beat, Date>>;
}

const HOUR = 3_600_000;
export const GB = 1_000_000_000;

/** More than this long since the beat, or, while there is none yet, since they are kept. */
function silent(beats: Signs['beats'], beat: Beat, limit: number, now: Date): boolean {
  const last = beats[beat] ?? beats.counting;
  return !last || now.getTime() - last.getTime() > limit;
}

/** The last email Khayt tried to send didn't go out: the next one that does puts it right. */
function emailsStuck({ emails, beats }: Signs): boolean {
  return emails && !!beats.emailFailed && !(beats.emailSent && beats.emailSent > beats.emailFailed);
}

/** The parts that don't work. A disk that can't be read isn't counted. */
export function partsDown(signs: Signs, now: Date): Part[] {
  const down: Record<Part, boolean> = {
    storage: !signs.storage,
    worker: silent(signs.beats, 'worker', (HEALTH.workerMinutes * HOUR) / 60, now),
    disk: signs.disk !== null && signs.disk.free < HEALTH.diskFreeGb * GB,
    backup: silent(signs.beats, 'backup', HEALTH.backupHours * HOUR, now),
    emails: emailsStuck(signs),
  };
  return PARTS.filter((part) => down[part]);
}

/** Whether someone outside the server asks how it is, so that they can tell Khayt's team when it stops. */
export function isWatched(beats: Signs['beats'], now: Date): boolean {
  return !!beats.watched && now.getTime() - beats.watched.getTime() <= HEALTH.watchedHours * HOUR;
}
