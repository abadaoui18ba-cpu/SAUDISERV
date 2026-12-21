import { describe, expect, it } from 'vitest';
import { isSender, parseEnv } from './env';

const BASE = { DATABASE_URL: 'postgresql://khayt_app:x@localhost:5432/khayt', AUTH_SECRET: 'a-random-value-of-more-than-32-characters-1234' };
const EXAMPLE = 'change-me-to-a-random-string-of-at-least-32-characters';

describe('the settings', () => {
  it('refuse the example secret of .env.example on a built app', () => {
    expect(() => parseEnv({ ...BASE, NODE_ENV: 'production', AUTH_SECRET: EXAMPLE })).toThrow(/AUTH_SECRET is the example/);
    expect(() => parseEnv({ ...BASE, NODE_ENV: 'production', DEV_OUTBOX_KEY: 'change-me-outbox-key' })).toThrow(/DEV_OUTBOX_KEY is the example/);
    expect(parseEnv({ ...BASE, NODE_ENV: 'production' }).AUTH_SECRET).toBe(BASE.AUTH_SECRET);
  });

  it('take it while developing', () => {
    expect(parseEnv({ ...BASE, NODE_ENV: 'development', AUTH_SECRET: EXAMPLE }).AUTH_SECRET).toBe(EXAMPLE);
  });

  it('refuse a short secret anywhere', () => {
    expect(() => parseEnv({ ...BASE, AUTH_SECRET: 'short' })).toThrow(/at least 32 characters/);
  });

  it('need a key and a sender to send emails through Resend', () => {
    expect(() => parseEnv({ ...BASE, EMAIL_DRIVER: 'resend' })).toThrow(/needs RESEND_API_KEY and EMAIL_FROM/);
    expect(() => parseEnv({ ...BASE, EMAIL_DRIVER: 'resend', RESEND_API_KEY: 're_0123456789abcdef' })).toThrow(/needs RESEND_API_KEY and EMAIL_FROM/);
    const e = parseEnv({ ...BASE, EMAIL_DRIVER: 'resend', RESEND_API_KEY: 're_0123456789abcdef', EMAIL_FROM: 'Khayt <no-reply@example.com>' });
    expect(e.EMAIL_DRIVER).toBe('resend');
    expect(parseEnv({ ...BASE, EMAIL_DRIVER: '' }).EMAIL_DRIVER).toBeUndefined();
    expect(() => parseEnv({ ...BASE, EMAIL_DRIVER: 'smtp' })).toThrow();
  });

  it('refuse the example Resend key on a built app', () => {
    const resend = { EMAIL_DRIVER: 'resend', RESEND_API_KEY: 'change-me-resend-api-key', EMAIL_FROM: 'no-reply@example.com' };
    expect(() => parseEnv({ ...BASE, NODE_ENV: 'production', ...resend })).toThrow(/RESEND_API_KEY is the example/);
  });

  it('take a sender as an address, or a name and an address', () => {
    expect(isSender('no-reply@usekhayt.com')).toBe(true);
    expect(isSender('Khayt <no-reply@usekhayt.com>')).toBe(true);
    expect(isSender('خيط <no-reply@usekhayt.com>')).toBe(true);
    expect(isSender('Khayt no-reply@usekhayt.com')).toBe(false);
    expect(isSender('Khayt <no-reply@usekhayt>')).toBe(false);
    expect(isSender('Khayt <a@b.com>, Other <c@d.com>')).toBe(false);
    expect(isSender('Kh"ayt <a@b.com>')).toBe(false);
  });
});
