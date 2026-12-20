import type { NextRequest } from 'next/server';
import { track } from '@/server/tracking';

/**
 * Where the app's pages send what they record about a visit (src/server/tracking.ts). Always
 * 204, whatever was kept: the answer says nothing, and the browser doesn't wait for it.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    await track(request);
  } catch (err) {
    console.error('[track]', err);
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
