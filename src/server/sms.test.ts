import { describe, expect, it } from 'vitest';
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
