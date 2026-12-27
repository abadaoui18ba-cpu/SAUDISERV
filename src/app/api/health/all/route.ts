import { connection } from 'next/server';
import { answerOutside } from '@/server/health';

/**
 * For a monitoring service outside the server (docs/operations.md, "Being told when something
 * stops"): 200 while the database, the storage, the worker, the disk and the backups are fine, 503
 * with the names of those that aren't.
 */
export async function GET() {
  await connection();
  const answer = await answerOutside();
  return Response.json(answer, { status: answer.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
