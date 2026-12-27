import { connection } from 'next/server';
import { databaseReachable } from '@/server/health';

/** For the container's health check and the update script: 200 when the app reaches its database. Everything else: ./all. */
export async function GET() {
  await connection();
  const ok = await databaseReachable();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
