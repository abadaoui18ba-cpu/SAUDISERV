import { afterEach, describe, expect, it, vi } from 'vitest';
import { devOutboxOpen } from './sms';

const KEY = 'outbox-key-for-a-test-deployment';

describe('the development outbox', () => {
  it('opens without a key only under pnpm dev, with the development adapter', () => {
    expect(devOutboxOpen(null, { SMS_DRIVER: 'dev', NODE_ENV: 'development', DEV_OUTBOX_KEY: undefined })).toBe(true);
    expect(devOutboxOpen(null, { SMS_DRIVER: 'dev', NODE_ENV: 'test', DEV_OUTBOX_KEY: undefined })).toBe(false);
    expect(devOutboxOpen(null, { SMS_DRIVER: 'dev', NODE_ENV: 'production', DEV_OUTBOX_KEY: undefined })).toBe(false);
  });

  it('opens on a built app only with its key', () => {
    const e = { SMS_DRIVER: 'dev', NODE_ENV: 'production', DEV_OUTBOX_KEY: KEY } as const;
    expect(devOutboxOpen(KEY, e)).toBe(true);
    expect(devOutboxOpen(`${KEY}x`, e)).toBe(false);
    expect(devOutboxOpen(KEY.slice(0, -1), e)).toBe(false);
    expect(devOutboxOpen('', e)).toBe(false);
    expect(devOutboxOpen(undefined, e)).toBe(false);
    expect(devOutboxOpen(['a'] as unknown as string, e)).toBe(false);
  });
});

describe('without a provider', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** The two modules as a server set up that way loads them: its settings are read once. */
  async function withDriver(driver: string | undefined) {
    vi.resetModules();
    vi.stubEnv('SMS_DRIVER', driver);
    vi.stubEnv('DATABASE_URL', 'postgresql://nobody@localhost/none');
    vi.stubEnv('AUTH_SECRET', 'a-secret-for-this-test-only-0123456789');
    return { ...(await import('./provider')), ...(await import('./sms')) };
  }

  it('is how a server starts: shops send their messages themselves, and nobody gets a texted code', async () => {
    for (const driver of [undefined, 'hand']) {
      const { messageProvider, sendsByHand, textsOn, smsProvider } = await withDriver(driver);
      expect(messageProvider()).toBeNull();
      expect(sendsByHand({ isDemo: false })).toBe(true);
      expect(textsOn()).toBe(false);
      // A code that can't go is an error, never a code that "was sent".
      await expect(smsProvider().send({ to: '+966500000000', body: '123456' })).rejects.toThrow('no provider is connected');
    }
  });

  it('the demo shop’s messages stay in the development outbox: its customers are invented', async () => {
    const { providerFor, sendsByHand } = await withDriver('hand');
    expect(sendsByHand({ isDemo: true })).toBe(false);
    expect(providerFor({ isDemo: true })?.name).toBe('dev');
  });

  it('the development adapter takes them all when it is asked for', async () => {
    const { messageProvider, sendsByHand, textsOn } = await withDriver('dev');
    expect(messageProvider()?.name).toBe('dev');
    expect(sendsByHand({ isDemo: false })).toBe(false);
    expect(textsOn()).toBe(true);
  });
});
