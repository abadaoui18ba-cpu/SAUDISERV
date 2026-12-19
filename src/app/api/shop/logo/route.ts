import { connection } from 'next/server';
import { logoVersion } from '@/domain/image';
import { shopLogoFile } from '@/server/shops';
import { getViewer } from '@/server/viewer';

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

/**
 * The shop's logo, for the people who work there. Pages ask for `?v=<version>`: a new logo
 * gets a new version, so the browser may keep each one for good.
 */
export async function GET(request: Request) {
  await connection();
  const viewer = await getViewer();
  if (!viewer) return nothing();
  const logo = await shopLogoFile(viewer);
  if (!logo) return nothing();

  const asked = new URL(request.url).searchParams.get('v');
  const headers = new Headers({
    'Content-Type': logo.file.contentType ?? 'application/octet-stream',
    'Cache-Control': asked === logoVersion(logo.key) ? 'private, max-age=31536000, immutable' : 'private, no-cache',
    // Opened on its own, the image can run nothing.
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  });
  if (logo.file.size !== undefined) headers.set('Content-Length', String(logo.file.size));
  return new Response(logo.file.body, { headers });
}
