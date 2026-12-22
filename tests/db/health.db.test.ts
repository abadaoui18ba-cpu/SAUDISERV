/**
 * The signs of life of the parts nobody sees (decision 371), against the database: what notes them,
 * what the console reads, and what a monitoring service outside the server is told.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Storage from '@/server/storage';
import { asAppRole, asOwner } from './helpers';

/** Whether the storage is made not to answer. */
const given = vi.hoisted(() => ({ storageDown: false }));
vi.mock('@/server/storage', async (original) => {
  const storage = await original<typeof Storage>();
  return { ...storage, storageAnswers: () => (given.storageDown ? Promise.resolve(false) : storage.storageAnswers()) };
});

const { answerOutside, beat, signsOfLife } = await import('@/server/health');

const MINUTE = 60_000;
const set = (name: string, minutesAgo: number) =>
  asOwner((c) =>
    c.query('INSERT INTO system_beats (name, at) VALUES ($1, now() - $2 * interval \'1 minute\') ON CONFLICT (name) DO UPDATE SET at = excluded.at', [name, minutesAgo]),
  );
const forget = (name: string) => asOwner((c) => c.query('DELETE FROM system_beats WHERE name = $1', [name]));

describe('the signs of life', () => {
  let before: { name: string; at: Date }[] = [];

  beforeAll(async () => {
    before = (await asOwner((c) => c.query<{ name: string; at: Date }>('SELECT name, at FROM system_beats'))).rows;
  });

  beforeEach(async () => {
    given.storageDown = false;
    await Promise.all([set('counting', 7 * 24 * 60), set('worker', 1), set('backup', 60), forget('watched')]);
  });

  afterAll(async () => {
    vi.useRealTimers();
    await asOwner(async (c) => {
      await c.query('DELETE FROM system_beats');
      for (const b of before) await c.query('INSERT INTO system_beats (name, at) VALUES ($1, $2)', [b.name, b.at]);
    });
  });

  it('are kept one per part, the last one only', async () => {
    await beat('worker');
    await beat('worker');
    const { beats, storage, disk } = await signsOfLife();
    expect(Date.now() - beats.worker!.getTime()).toBeLessThan(MINUTE);
    expect(Object.keys(beats).sort()).toEqual(['backup', 'counting', 'worker']);
    // The real storage of the tests answers, and the disk is this machine's.
    expect(storage).toBe(true);
    expect(disk!.free).toBeGreaterThan(0);
    expect(disk!.total).toBeGreaterThan(disk!.free);
  });

  it('are the app’s to read and note, for no shop in particular', async () => {
    await asAppRole(async (c) => {
      expect((await c.query("SELECT name FROM system_beats WHERE name = 'counting'")).rows).toHaveLength(1);
      await expect(c.query("INSERT INTO system_beats (name, at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET at = excluded.at")).resolves.toBeDefined();
    });
  });

  it('answer a monitoring service with what doesn’t work, and note that one asks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    // Each question here comes a minute after the one before, so everything is looked at again.
    let asked = 0;
    const ask = () => {
      vi.setSystemTime(start + ++asked * MINUTE);
      return answerOutside();
    };
    const down = async () => (await ask()).down.filter((part) => part !== 'disk'); // the room on this machine's disk isn't the test's

    expect(await down()).toEqual([]);
    expect((await signsOfLife()).beats.watched?.getTime()).toBe(start + MINUTE);

    await set('backup', 40 * 60);
    expect(await down()).toEqual(['backup']);
    await set('worker', 30);
    expect(await down()).toEqual(['worker', 'backup']);
    given.storageDown = true;
    const answer = await ask();
    expect(answer.ok).toBe(false);
    expect(answer.down).toEqual(expect.arrayContaining(['storage', 'worker', 'backup']));

    // Asked again at once, by anyone: the same answer, without looking.
    given.storageDown = false;
    expect(await answerOutside()).toBe(answer);
  });
});
