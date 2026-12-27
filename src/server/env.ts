import { z } from 'zod';

/** docker-compose passes unset optional variables as empty strings. */
const optional = <T extends z.ZodType>(type: T) => z.preprocess((v) => (v === '' ? undefined : v), type.optional());

/** How the example values in .env.example begin. */
const EXAMPLE_PREFIX = 'change-me';

/** An email address, as the From line takes it. */
const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/** A sender: `Name <address>` or the address alone, the name without the characters that end it. */
export function isSender(value: string): boolean {
  const named = /^([^<>"\r\n]{1,80}) <([^<>\s]+)>$/.exec(value);
  return ADDRESS.test(named ? named[2]! : value);
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The restricted app role; row-level security always applies to it. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is not set. Copy .env.example to .env.'),
  /** The app's public address, used in links sent by SMS. */
  APP_URL: z.url().default('http://localhost:3000'),
  /** Key for the hashes of sign-in codes and network addresses. */
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters. See .env.example.'),
  /**
   * Who sends the shops' messages (decision 342). hand: no sending service is connected yet, and
   * the shop sends each message itself, from its WhatsApp, with one press (src/server/sending.ts);
   * nobody signs in with a texted code. dev: the development adapter keeps them on /dev/outbox. A
   * provider's adapter, once the owner chooses one, adds its name here.
   */
  SMS_DRIVER: z.enum(['hand', 'dev']).default('hand'),
  /** Opens /dev/outbox on a production build (for a test deployment). Unset: development only. */
  DEV_OUTBOX_KEY: optional(z.string().min(16, 'DEV_OUTBOX_KEY must be at least 16 characters.')),
  /** The Chromium that prints documents (src/server/pdf.ts). Unset: the browser Playwright installed. */
  CHROMIUM_PATH: optional(z.string().min(1)),
  /**
   * Proxies in front of the app that add to X-Forwarded-For (a load balancer, a TLS terminator):
   * the caller's address is that many entries from the end (src/server/request.ts).
   */
  TRUSTED_PROXY_HOPS: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(5).default(1)),
  /** The worker answers GET /health on this port once it runs jobs (the browser tests wait for it). Unset: no health port. */
  WORKER_HEALTH_PORT: optional(z.coerce.number().int().min(1).max(65535)),
  /**
   * Signing in with Google (src/server/auth/google.ts): the OAuth client made in Google Cloud for this
   * site, whose redirect address is APP_URL/api/auth/google/callback. Both unset: no Google button.
   */
  GOOGLE_CLIENT_ID: optional(z.string().min(10)),
  GOOGLE_CLIENT_SECRET: optional(z.string().min(10)),
  /** Where people write to Khayt's team, shown on the forgot-password page, and where replies to Khayt's emails go. Unset: no address. */
  SUPPORT_EMAIL: optional(z.email()),
  /**
   * Emails (decision 266): unset, Khayt sends none and asks nobody to confirm an address; dev keeps
   * them on /dev/outbox; resend sends them through Resend's API (src/server/email.ts).
   */
  EMAIL_DRIVER: optional(z.enum(['dev', 'resend'])),
  /** Resend's API key, with sending access (deploy/set-email.sh writes it on the server). */
  RESEND_API_KEY: optional(z.string().min(10)),
  /** The sender of Khayt's emails, `Name <address>` on a domain the provider has verified. */
  EMAIL_FROM: optional(z.string().refine(isSender, 'EMAIL_FROM must be an address, or a name and an address: Khayt <no-reply@example.com>.')),
  /**
   * E-invoicing with ZATCA (src/server/modules/einv): which of its environments Khayt works with. sandbox
   * tries the software, simulation is a shop's trial, production is the real one. Unset: e-invoicing
   * isn't there, and nothing shows it.
   */
  ZATCA_ENV: optional(z.enum(['sandbox', 'simulation', 'production'])),
  /** Seals the showrooms' stamping keys in the database. Lost or changed, every showroom has to be connected again. */
  EINV_KEY_SECRET: optional(z.string().min(32, 'EINV_KEY_SECRET must be at least 32 characters.')),
  /** Another address in place of ZATCA's, for the tests. */
  ZATCA_URL: optional(z.url()),
}).superRefine((e, ctx) => {
  if (!e.ZATCA_ENV !== !e.EINV_KEY_SECRET) {
    ctx.addIssue({ code: 'custom', path: ['EINV_KEY_SECRET'], message: 'Set both ZATCA_ENV and EINV_KEY_SECRET, or neither.' });
  }
  if (e.ZATCA_URL && e.ZATCA_ENV !== 'sandbox') {
    ctx.addIssue({ code: 'custom', path: ['ZATCA_URL'], message: 'ZATCA_URL is for the tests: it works only with ZATCA_ENV=sandbox.' });
  }
  if (!e.GOOGLE_CLIENT_ID !== !e.GOOGLE_CLIENT_SECRET) {
    ctx.addIssue({ code: 'custom', path: ['GOOGLE_CLIENT_SECRET'], message: 'Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.' });
  }
  if (e.EMAIL_DRIVER === 'resend' && (!e.RESEND_API_KEY || !e.EMAIL_FROM)) {
    ctx.addIssue({ code: 'custom', path: ['EMAIL_DRIVER'], message: 'EMAIL_DRIVER=resend needs RESEND_API_KEY and EMAIL_FROM (deploy/set-email.sh sets all three).' });
  }
  // A built app never runs on a value copied from .env.example: whoever read the file could make the hashes.
  if (e.NODE_ENV !== 'production') return;
  if (e.AUTH_SECRET.startsWith(EXAMPLE_PREFIX)) {
    ctx.addIssue({ code: 'custom', path: ['AUTH_SECRET'], message: 'AUTH_SECRET is the example from .env.example. Set a random value (for example: openssl rand -base64 48).' });
  }
  if (e.GOOGLE_CLIENT_SECRET?.startsWith(EXAMPLE_PREFIX)) {
    ctx.addIssue({ code: 'custom', path: ['GOOGLE_CLIENT_SECRET'], message: 'GOOGLE_CLIENT_SECRET is the example from .env.example. Set the client secret from Google Cloud, or leave both Google values unset.' });
  }
  if (e.RESEND_API_KEY?.startsWith(EXAMPLE_PREFIX)) {
    ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'RESEND_API_KEY is the example from .env.example. Set the key from Resend, or leave it unset.' });
  }
  if (e.EINV_KEY_SECRET?.startsWith(EXAMPLE_PREFIX)) {
    ctx.addIssue({ code: 'custom', path: ['EINV_KEY_SECRET'], message: 'EINV_KEY_SECRET is the example from .env.example. Set a random value (for example: openssl rand -base64 48).' });
  }
  if (e.DEV_OUTBOX_KEY?.startsWith(EXAMPLE_PREFIX)) {
    ctx.addIssue({ code: 'custom', path: ['DEV_OUTBOX_KEY'], message: 'DEV_OUTBOX_KEY is the example from .env.example. Set a random value, or leave it unset.' });
  }
});

export type Env = z.infer<typeof schema>;

/** Reads and checks the settings; throws with what is wrong. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return schema.parse(source);
}

let cached: Env | undefined;

/** Server environment, validated on first use (not at import, so builds work without it). */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

const storageSchema = z.object({
  /** Only S3-compatible storage exists: AWS S3, or any service that speaks its API. */
  STORAGE_DRIVER: z.enum(['s3']).default('s3'),
  /** Unset for AWS itself; the service's address otherwise (locally the Versity S3 Gateway). */
  S3_ENDPOINT: optional(z.url()),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3, 'S3_BUCKET is not set. See .env.example.'),
  S3_ACCESS_KEY_ID: z.string().min(1, 'S3_ACCESS_KEY_ID is not set. See .env.example.'),
  S3_SECRET_ACCESS_KEY: z.string().min(1, 'S3_SECRET_ACCESS_KEY is not set. See .env.example.'),
  /** bucket in the path (http://host/bucket/key) rather than in the host name */
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type StorageEnv = z.infer<typeof storageSchema>;

let storageCached: StorageEnv | undefined;

/** File storage settings, checked when a file is first stored or read: nothing else needs them. */
export function storageEnv(): StorageEnv {
  storageCached ??= storageSchema.parse(process.env);
  return storageCached;
}

/** Cookies are marked Secure when the app is served over HTTPS. */
export function secureCookies(): boolean {
  return env().APP_URL.startsWith('https://');
}
