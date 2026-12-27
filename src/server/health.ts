import 'server-only';
import { statfs } from 'node:fs/promises';
import { partsDown, type Beat, type Part, type Signs } from '@/domain/health';
import { db } from './db';
import { env } from './env';
import { storageAnswers } from './storage';

/** Whether the app reaches its database. Reads no shop data. */
export async function databaseReachable(): Promise<boolean> {
  try {
    await db().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

/** Notes that this part shows itself now. A backup notes its own (scripts/backup.ts), sendEmail() how each email went. */
export async function beat(name: Beat): Promise<void> {
  const at = new Date();
  await db().systemBeat.upsert({ where: { name }, create: { name, at }, update: { at } });
}

/** The disk the app runs on: on Khayt's server, the one that holds everything. */
async function diskSpace(): Promise<Signs['disk']> {
  try {
    const s = await statfs('/');
    return s.blocks > 0 ? { free: s.bavail * s.bsize, total: s.blocks * s.bsize } : null;
  } catch {
    return null;
  }
}

/** What each part that nobody sees shows now (src/domain/health.ts). */
export async function signsOfLife(): Promise<Signs> {
  const [rows, storage, disk] = await Promise.all([db().systemBeat.findMany(), storageAnswers(), diskSpace()]);
  return { storage, disk, emails: env().EMAIL_DRIVER !== undefined, beats: Object.fromEntries(rows.map((r) => [r.name, r.at])) };
}

export interface OutsideAnswer {
  ok: boolean;
  down: (Part | 'database')[];
}

/** Anyone may ask, so everything is looked at again only this long after the last time. */
const ANSWER_MS = 30_000;
let last: { at: number; answer: Promise<OutsideAnswer> } | undefined;

async function lookNow(): Promise<OutsideAnswer> {
  try {
    const signs = await signsOfLife();
    await beat('watched');
    const down = partsDown(signs, new Date());
    if (down.length) console.error('[health] not working:', down.join(', '));
    return { ok: down.length === 0, down };
  } catch (err) {
    console.error('[health]', err);
    return { ok: false, down: ['database'] };
  }
}

/** For a monitoring service outside the server: whether every part works, and which don't. */
export function answerOutside(): Promise<OutsideAnswer> {
  const now = Date.now();
  if (!last || now - last.at > ANSWER_MS) last = { at: now, answer: lookNow() };
  return last.answer;
}
