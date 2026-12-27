import { connection } from 'next/server';
import { workerLogo } from '@/server/modules/team/phone';

/** The shop's logo at the top of a worker's own page, for as long as their link works (which the service checks, with the section). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  await connection();
  const file = await workerLogo((await params).token);
  if (!file) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const headers = new Headers({
    'Content-Type': file.contentType ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=86400',
    // Opened on its own, the image can run nothing.
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  });
  if (file.size !== undefined) headers.set('Content-Length', String(file.size));
  return new Response(file.body, { headers });
}
