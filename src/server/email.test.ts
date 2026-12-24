import { describe, expect, it, vi } from 'vitest';
import { emailDriver, emailProviderName, emailsOn, RESEND_URL, resendDriver, sendEmail, type EmailDriver } from './email';
import type { Env } from './env';

/** How the emails went, as noted for the console (src/server/health.ts); the database isn't there. */
const noted = vi.hoisted(() => [] as string[]);
vi.mock('./health', () => ({
  beat: async (name: string) => {
    noted.push(name);
    if (name === 'emailFailed') throw new Error('no database');
  },
}));

const EMAIL = { to: 'owner@example.com', subject: 'Your Khayt code: 123456', html: '<p>123456</p>', text: '123456' };
const SETTINGS = { apiKey: 're_test_0123456789', from: 'Khayt <no-reply@example.com>', replyTo: 'help@example.com' };

/** A stand-in for Resend's API that answers with this status and body, and keeps the requests. */
function api(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe('the Resend driver', () => {
  it('posts the email to Resend with the key, an idempotency key and the reply address', async () => {
    const { fetcher, calls } = api(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
    const outcome = await resendDriver(SETTINGS, fetcher).send(EMAIL, 'email-code-1');
    expect(outcome).toEqual({ ok: true, ref: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toBe(RESEND_URL);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${SETTINGS.apiKey}`);
    expect(headers['Idempotency-Key']).toBe('email-code-1');
    expect(headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({
      from: SETTINGS.from,
      to: [EMAIL.to],
      subject: EMAIL.subject,
      html: EMAIL.html,
      text: EMAIL.text,
      reply_to: SETTINGS.replyTo,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends answers to the address the email names, before the settings’ own', async () => {
    const { fetcher, calls } = api(200, { id: 'x' });
    await resendDriver(SETTINGS, fetcher).send({ ...EMAIL, replyTo: 'team@example.com' }, 'k');
    await resendDriver(SETTINGS, fetcher).send({ ...EMAIL, replyTo: null }, 'k');
    expect(calls.map((c) => JSON.parse(String(c.init.body)).reply_to)).toEqual(['team@example.com', SETTINGS.replyTo]);
  });

  it('sends no reply address when Khayt has none', async () => {
    const { fetcher, calls } = api(200, { id: 'x' });
    await resendDriver({ apiKey: SETTINGS.apiKey, from: SETTINGS.from }, fetcher).send(EMAIL, 'k');
    expect(JSON.parse(String(calls[0]!.init.body))).not.toHaveProperty('reply_to');
  });

  it('says a refusal needs a change of settings, and a quota or Resend’s own trouble may pass', async () => {
    const refused = await resendDriver(SETTINGS, api(403, { statusCode: 403, name: 'validation_error', message: 'The domain is not verified.' }).fetcher).send(EMAIL, 'k');
    expect(refused).toEqual({ ok: false, error: '403 validation_error: The domain is not verified.', retry: false });
    const quota = await resendDriver(SETTINGS, api(429, { name: 'daily_quota_exceeded', message: 'You have reached your daily email sending quota.' }).fetcher).send(EMAIL, 'k');
    expect(quota).toMatchObject({ ok: false, retry: true });
    const address = await resendDriver(SETTINGS, api(422, { name: 'validation_error', message: 'Invalid `to` field. The email address needs to follow the format.' }).fetcher).send(EMAIL, 'k');
    expect(address).toMatchObject({ ok: false, retry: false, badAddress: true });
    const from = await resendDriver(SETTINGS, api(422, { name: 'validation_error', message: 'Invalid `from` field.' }).fetcher).send(EMAIL, 'k');
    expect(from).not.toHaveProperty('badAddress');
    const down = await resendDriver(SETTINGS, api(500, { name: 'internal_server_error' }).fetcher).send(EMAIL, 'k');
    expect(down).toEqual({ ok: false, error: '500 internal_server_error', retry: true });
  });

  it('takes an answer without an id as a failure', async () => {
    expect(await resendDriver(SETTINGS, api(200, {}).fetcher).send(EMAIL, 'k')).toMatchObject({ ok: false, retry: false });
  });

  it('may try again when Resend doesn’t answer', async () => {
    const fetcher = vi.fn(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    }) as unknown as typeof fetch;
    expect(await resendDriver(SETTINGS, fetcher).send(EMAIL, 'k')).toEqual({ ok: false, error: 'no answer (TimeoutError)', retry: true });
  });
});

describe('sending an email', () => {
  const driver = (...outcomes: Awaited<ReturnType<EmailDriver['send']>>[]) => {
    const send = vi.fn(async () => outcomes.shift() ?? { ok: false as const, error: 'none left', retry: false });
    return { name: 'test', send } satisfies EmailDriver;
  };

  it('tries once more, with the same key, when that may help', async () => {
    vi.useFakeTimers();
    const d = driver({ ok: false, error: '503', retry: true }, { ok: true, ref: 'r1' });
    const sent = sendEmail(EMAIL, 'key-1', d);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await sent).toEqual({ ok: true, ref: 'r1' });
    expect(d.send.mock.calls.map((c) => (c as unknown[])[1])).toEqual(['key-1', 'key-1']);
    expect(noted.splice(0)).toEqual(['emailSent']);
    vi.useRealTimers();
  });

  it('doesn’t try again a refusal that needs a change of settings', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = driver({ ok: false, error: '403 validation_error', retry: false });
    // The answer is the same when it can't be noted.
    expect(await sendEmail(EMAIL, 'key-2', d)).toMatchObject({ ok: false });
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('403 validation_error'));
    expect(noted.splice(0)).toEqual(['emailFailed']);
    // An address that nobody could write to says nothing about Khayt's emails.
    await sendEmail(EMAIL, 'key-2b', driver({ ok: false, error: '422 validation_error', retry: false, badAddress: true }));
    expect(noted).toEqual([]);
    error.mockRestore();
  });

  it('sends nothing when emails are off', async () => {
    expect(await sendEmail(EMAIL, 'key-3', null)).toMatchObject({ ok: false, retry: false });
    expect(noted).toEqual([]);
  });
});

describe('the settings for emails', () => {
  const base = { NODE_ENV: 'test', SMS_DRIVER: 'dev', TRUSTED_PROXY_HOPS: 1 } as unknown as Env;

  it('turn emails on with a driver, and name Resend only when it sends them', () => {
    expect(emailsOn({ EMAIL_DRIVER: undefined })).toBe(false);
    expect(emailsOn({ EMAIL_DRIVER: 'dev' })).toBe(true);
    expect(emailDriver({ ...base, EMAIL_DRIVER: undefined })).toBeNull();
    expect(emailDriver({ ...base, EMAIL_DRIVER: 'dev' })?.name).toBe('dev');
    expect(emailDriver({ ...base, EMAIL_DRIVER: 'resend', RESEND_API_KEY: SETTINGS.apiKey, EMAIL_FROM: SETTINGS.from })?.name).toBe('resend');
    expect(emailProviderName({ EMAIL_DRIVER: 'dev' })).toBeNull();
    expect(emailProviderName({ EMAIL_DRIVER: 'resend' })).toBe('Resend');
  });
});
