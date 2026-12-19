import { canManageShop } from '@/domain/roles';
import { exportCustomer } from '@/server/customers';
import { getViewer } from '@/server/viewer';

/**
 * A copy of everything the shop holds about a customer, on their request (PDPL). The owner's;
 * anyone else gets the same answer as for a customer that doesn't exist.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || !canManageShop(viewer.role)) return new Response('Not found', { status: 404 });
  const { id } = await params;
  const data = await exportCustomer(viewer, id);
  if (!data) return new Response('Not found', { status: 404 });
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="customer-${id}-${day}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
