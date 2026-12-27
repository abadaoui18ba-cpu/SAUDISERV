import { llmsIndex } from '@/content/knowledge/llms';
import { env } from '@/server/env';

/** Read when asked for: the address is this server's (APP_URL), not the build's. */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return new Response(llmsIndex(env().APP_URL.replace(/\/$/, '')), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
