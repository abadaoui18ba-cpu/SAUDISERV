import { describe, expect, it } from 'vitest';
import { browserEnv, inTurn, newTurns, PrinterBusy } from './pdf';

describe('the browser that prints documents', () => {
  it('sees only what it needs of the environment, never the secrets', () => {
    const env = browserEnv({
      PATH: '/usr/bin',
      HOME: '/home/node',
      TZ: 'Asia/Riyadh',
      FONTCONFIG_PATH: '/etc/fonts',
      AUTH_SECRET: 'x'.repeat(40),
      DATABASE_URL: 'postgresql://khayt_app:secret@db:5432/khayt',
      S3_SECRET_ACCESS_KEY: 'secret',
      SMS_API_KEY: 'secret',
      NODE_ENV: 'production',
    });
    expect(env).toEqual({ PATH: '/usr/bin', HOME: '/home/node', TZ: 'Asia/Riyadh', FONTCONFIG_PATH: '/etc/fonts' });
  });
});

describe('turns at the printer', () => {
  const later = () => {
    let done!: () => void;
    const promise = new Promise<void>((resolve) => (done = resolve));
    return { promise, done };
  };

  it('run a few at once, keep the rest waiting in order, and refuse past the wait', async () => {
    const turns = newTurns();
    const order: number[] = [];
    const jobs = [0, 1, 2, 3].map(() => later());
    const runs = jobs.map((job, i) =>
      inTurn(turns, 2, 2, async () => {
        order.push(i);
        await job.promise;
        return i;
      }),
    );
    await Promise.resolve();
    expect(turns.running).toBe(2);
    expect(turns.queue).toHaveLength(2);
    await expect(inTurn(turns, 2, 2, async () => 9)).rejects.toBeInstanceOf(PrinterBusy);

    for (const job of jobs) job.done();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
    expect(order).toEqual([0, 1, 2, 3]);
    expect(turns).toEqual({ running: 0, queue: [] });
  });

  it('give the turn back when the work fails', async () => {
    const turns = newTurns();
    await expect(inTurn(turns, 1, 0, async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(await inTurn(turns, 1, 0, async () => 'yes')).toBe('yes');
  });
});
