import { describe, expect, it } from 'vitest';
import { browserEnv } from './pdf';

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
