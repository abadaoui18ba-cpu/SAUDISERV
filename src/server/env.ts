import { z } from 'zod';

/** docker-compose passes unset optional variables as empty strings. */
const optional = <T extends z.ZodType>(type: T) => z.preprocess((v) => (v === '' ? undefined : v), type.optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The restricted app role; row-level security always applies to it. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is not set. Copy .env.example to .env.'),
  /** The app's public address, used in links sent by SMS. */
  APP_URL: z.url().default('http://localhost:3000'),
  /** Key for the hashes of sign-in codes and network addresses. */
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters. See .env.example.'),
  /** SMS provider. Only the development adapter exists until the owner chooses a provider. */
  SMS_DRIVER: z.enum(['dev']).default('dev'),
  /** Opens /dev/outbox on a production build (for a test deployment). Unset: development only. */
  DEV_OUTBOX_KEY: optional(z.string().min(16, 'DEV_OUTBOX_KEY must be at least 16 characters.')),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Server environment, validated on first use (not at import, so builds work without it). */
export function env(): Env {
  cached ??= schema.parse(process.env);
  return cached;
}

/** Cookies are marked Secure when the app is served over HTTPS. */
export function secureCookies(): boolean {
  return env().APP_URL.startsWith('https://');
}
