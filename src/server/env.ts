import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The restricted app role; row-level security always applies to it. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is not set. Copy .env.example to .env.'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Server environment, validated on first use (not at import, so builds work without it). */
export function env(): Env {
  cached ??= schema.parse(process.env);
  return cached;
}
