import { connection } from 'next/server';
import { databaseReachable } from '@/server/health';

/** For the container health check and the host's uptime monitor: 200 when the database answers. */
export async function GET() {
  await connection();
  const ok = await databaseReachable();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
