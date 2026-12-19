import { connection } from 'next/server';
import { canDesign } from '@/domain/roles';
import { approvalFileKey } from '@/server/designs';
import { getFile } from '@/server/storage';
import { getViewer } from '@/server/viewer';

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

/**
 * The customer's signature, or the picture of the design they approved, for the shop's
 * studio. A version is approved once, so its files never change.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; version: string; kind: string }> }) {
  await connection();
  const viewer = await getViewer();
  if (!viewer || !canDesign(viewer.role)) return nothing();
  const { id, version, kind } = await params;
  if (kind !== 'signature' && kind !== 'image') return nothing();
  const key = await approvalFileKey(viewer, id, Number(version), kind);
  const file = key ? await getFile(key) : null;
  if (!file) return nothing();

  const headers = new Headers({
    'Content-Type': file.contentType ?? 'application/octet-stream',
    'Cache-Control': 'private, max-age=31536000, immutable',
    // Opened on its own, the image can run nothing.
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  });
  if (file.size !== undefined) headers.set('Content-Length', String(file.size));
  return new Response(file.body, { headers });
}
