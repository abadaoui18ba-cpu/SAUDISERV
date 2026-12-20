import { connection } from 'next/server';
import { optOutLogo } from '@/server/messages';

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

/** The shop's logo at the top of the page that stops its offers, for as long as the link exists. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const file = await optOutLogo(token);
  if (!file) return nothing();

  const headers = new Headers({
    'Content-Type': file.contentType ?? 'application/octet-stream',
    // The shop may change its logo; a day is fresh enough for a customer's page.
    'Cache-Control': 'private, max-age=86400',
    // Opened on its own, the image can run nothing.
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  });
  if (file.size !== undefined) headers.set('Content-Length', String(file.size));
  return new Response(file.body, { headers });
}
