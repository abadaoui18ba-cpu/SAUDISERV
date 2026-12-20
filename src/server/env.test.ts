import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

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
});
